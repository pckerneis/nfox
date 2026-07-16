import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync } from "node:fs";
import { dirname, extname, join, relative, basename, sep, resolve as resolvePath } from "node:path";
import { parseDocument } from "./parse.js";
import { parseFrontmatter } from "./frontmatter.js";
import { styles, visibleLength, clip } from "./ansi.js";
import { renderAsAnsi } from "./terminal/render.js";
import { buildLayout } from "./terminal/layout.js";
import { decodeClassicNfo, buildNfoLayout } from "./terminal/nfo.js";
import { createScreen, openExternalLink, copyToClipboard } from "./terminal/screen.js";
import { hitTest } from "./terminal/hit-test.js";
import { executeStatements } from "./expr.js";
import {
    clampScroll,
    computeScrollbar,
    renderVerticalScrollbar,
    renderHorizontalScrollbar,
    offsetForDrag
} from "./terminal/viewport.js";

const HORIZONTAL_SCROLL_STEP = 4;
// Wheel scroll moves by a few lines per notch rather than one, so a physical
// scroll wheel (which reports one event per detent, not per pixel/line)
// feels like it's actually moving the viewport.
const WHEEL_SCROLL_STEP = 3;
export const TICK_INTERVAL_MS = 30;
export const TOAST_DURATION_MS = 3000;
// A focused input/textarea's caret blinks on a timer rather than relying on
// the terminal's own SGR blink attribute (widely unsupported/disabled),
// matching the ~530ms rate most terminal emulators use for their own cursor.
export const CARET_BLINK_INTERVAL_MS = 530;

// Walks the AST once collecting every `@on ...` handler by event kind: fired
// once at startup ("open"), once per frame-loop tick ("tick"), by
// `[action:id|...]` id, or by key name. Handlers only ever appear alongside
// prose (top level, or nested in a quote/conditional) — list items and table
// cells are inline-only and can't contain one.
function collectHandlers(nodes) {
    const handlers = { open: [], tick: [], actions: new Map(), keys: new Map() };

    function walk(list) {
        for (const node of list) {
            if (node.type === "handler") {
                if (node.event === "open") handlers.open.push(node.statements);
                else if (node.event === "tick") handlers.tick.push(node.statements);
                else if (node.event.startsWith("action:")) handlers.actions.set(node.event.slice("action:".length), node.statements);
                else if (node.event.startsWith("key:")) handlers.keys.set(node.event.slice("key:".length), node.statements);
            } else if (node.type === "quote") {
                walk(node.children);
            } else if (node.type === "conditional") {
                walk(node.consequent);
                if (node.alternate) walk(node.alternate);
            }
        }
    }

    walk(nodes);
    return handlers;
}

function buildInitialState(ast) {
    return { ...structuredClone(ast.model), frame: 0, time: 0 };
}

function defaultReportFatalError(message) {
    console.error(message);
    process.exit(1);
}

// A relative link may omit the extension ("widget-reference" for
// "widget-reference.nfox") — only fill one in when the target genuinely has
// none, so a link to a file that legitimately has a dot in its name
// (unusual, but not this function's call) is left alone.
function withDefaultExtension(path) {
    return extname(path) ? path : path + ".nfox";
}

// Every `.nfox` file under `baseDir`, recursively — the file list `list`'s
// effect scans before applying a plan's filters.
function collectDocumentPaths(baseDir) {
    const results = [];

    for (const entry of readdirSync(baseDir, { withFileTypes: true })) {
        const full = join(baseDir, entry.name);
        if (entry.isDirectory()) results.push(...collectDocumentPaths(full));
        else if (entry.name.endsWith(".nfox")) results.push(full);
    }

    return results;
}

// Query plans (see querying-reference): a plan is an array of tuples built
// by the pure `query`/`filterBy`/`sortBy`/`limit`/`offset`/`union` functions
// in expr.js. `list`, below, is the one effect that resolves a plan against
// real documents, so the plan-walking logic lives here rather than there.

function assertScalarField(field, op, value) {
    if (Array.isArray(value))
        throw new Error(`Operator "${op}" isn't defined for array field "${field}" — use "includes"`);
}

function assertArrayField(field, value) {
    if (!Array.isArray(value))
        throw new Error(`Operator "includes" isn't defined for scalar field "${field}" — use "=="`);
}

function assertStringField(field, op, value) {
    if (typeof value !== "string")
        throw new Error(`Operator "${op}" isn't defined for field "${field}" unless its value is a string`);
}

// A field that's absent from frontmatter and one explicitly written `null`
// are the same case throughout — see "comparing against null" in
// querying-reference.
function evaluateFilter(fields, field, op, value) {
    const raw = fields[field];
    const fieldValue = raw === undefined ? null : raw;
    const isNullish = fieldValue === null;

    switch (op) {
        case "==":
            if (value === null) return isNullish;
            if (isNullish) return false;
            assertScalarField(field, op, fieldValue);
            return fieldValue === value;

        case "!=":
            if (value === null) return !isNullish;
            if (isNullish) return true;
            assertScalarField(field, op, fieldValue);
            return fieldValue !== value;

        case "<":
        case "<=":
        case ">":
        case ">=":
            if (isNullish) return false;
            assertScalarField(field, op, fieldValue);
            if (op === "<") return fieldValue < value;
            if (op === "<=") return fieldValue <= value;
            if (op === ">") return fieldValue > value;
            return fieldValue >= value;

        case "includes":
            if (isNullish) return false;
            assertArrayField(field, fieldValue);
            return fieldValue.includes(value);

        case "contains":
            if (isNullish) return false;
            assertStringField(field, op, fieldValue);
            return fieldValue.includes(value);

        case "startsWith":
            if (isNullish) return false;
            assertStringField(field, op, fieldValue);
            return fieldValue.startsWith(value);

        case "endsWith":
            if (isNullish) return false;
            assertStringField(field, op, fieldValue);
            return fieldValue.endsWith(value);

        default:
            throw new Error(`Unknown query operator "${op}"`);
    }
}

// Phase 1 (selection): AND every `filter`/`union` tuple in `plan` against
// one candidate's frontmatter `fields` — `sort`/`limit`/`offset` tuples are
// shaping-phase only and are skipped here. A `union` tuple ORs its two
// sub-plans, each itself AND-ed internally by the same recursion — this is
// what makes `union`'s per-branch dedupe implicit: a document is tested
// once against the merged predicate rather than merged from two separately
// collected lists.
function planMatches(fields, plan) {
    return plan.every(([kind, ...rest]) => {
        if (kind === "filter") {
            const [field, op, value] = rest;
            return evaluateFilter(fields, field, op, value);
        }

        if (kind === "union") {
            const [qa, qb] = rest;
            return planMatches(fields, qa) || planMatches(fields, qb);
        }

        return true;
    });
}

// Phase 2 (shaping): sort, then offset, then limit, in that fixed order
// regardless of where each tuple sits in `plan` — and only the last
// occurrence of each kind takes effect, per "execution order" in
// querying-reference.
function shapeResults(plan, docs) {
    let sortTuple, offsetTuple, limitTuple;

    for (const tuple of plan) {
        if (tuple[0] === "sort") sortTuple = tuple;
        else if (tuple[0] === "offset") offsetTuple = tuple;
        else if (tuple[0] === "limit") limitTuple = tuple;
    }

    let result = docs;

    if (sortTuple) {
        const [, field, dir] = sortTuple;
        const factor = dir === "desc" ? -1 : 1;
        result = [...result].sort((a, b) => {
            const av = a.fields[field] ?? null;
            const bv = b.fields[field] ?? null;
            if (av < bv) return -factor;
            if (av > bv) return factor;
            return 0;
        });
    }

    if (offsetTuple) result = result.slice(offsetTuple[1]);
    if (limitTuple) result = result.slice(0, limitTuple[1]);

    return result;
}

// The `.nfos` store backing `save`/`load` lives next to the document, same
// basename, e.g. "widget.nfox" -> "widget.nfos" — a sibling file rather than
// something under the document's own frontmatter/model so it persists across
// edits to the document's content and isn't reset by `navigateTo`'s
// `structuredClone(ast.model)`.
function storePathFor(docPath) {
    return join(dirname(docPath), basename(docPath, extname(docPath)) + ".nfos");
}

// Values are JSON-encoded on write and decoded on read so numbers, strings
// and booleans round-trip exactly, while the file itself stays a plain
// `<key>=<value>` text format.
function readStore(storePath) {
    const store = new Map();
    if (!existsSync(storePath)) return store;

    for (const line of readFileSync(storePath, "utf8").split("\n")) {
        if (!line) continue;
        const eq = line.indexOf("=");
        if (eq === -1) continue;
        store.set(line.slice(0, eq), line.slice(eq + 1));
    }
    return store;
}

function writeStore(storePath, store) {
    const lines = [...store.entries()].map(([key, value]) => `${key}=${value}`);
    writeFileSync(storePath, lines.length ? lines.join("\n") + "\n" : "", "utf8");
}

// Wires the pure pieces (layout, viewport math) to a real terminal: owns
// scroll/focus/app state, the tick/key/resize event loop, and drawing a
// frame. `screen` is injectable so this can be driven by a fake in tests
// without a real TTY.
export function runCli(filePath, { screen = createScreen(), openExternal = openExternalLink, writeClipboard = copyToClipboard, reportFatalError = defaultReportFatalError } = {}) {
    // `filePath` may name either a document directly, or a folder whose
    // "index.nfox" is opened instead — either way, its directory becomes the
    // root that anchors every root-relative ("/…") link for the rest of the
    // session, regardless of which document is currently on screen.
    const resolvedInput = resolvePath(filePath);
    const isFolder = existsSync(resolvedInput) && statSync(resolvedInput).isDirectory();
    const rootDir = isFolder ? resolvedInput : dirname(resolvedInput);
    const indexPath = join(rootDir, "index.nfox");

    if (isFolder && !existsSync(indexPath)) {
        reportFatalError(`No index.nfox found in ${rootDir}`);
        return;
    }

    const entryPath = isFolder ? indexPath : resolvedInput;
    let currentDir = rootDir;
    let currentPath = entryPath;

    let ast, handlers, state;
    // "nfox" (the default) parses/lays out the AST as usual; "nfo" is a
    // classic plain-text file — no parsing, no widgets, just its decoded
    // lines below, rendered through buildNfoLayout instead of buildLayout.
    let docType = "nfox";
    let nfoLines = [];

    // Statement-level effects reachable from any `@on ... @end` handler via a
    // bare call statement (e.g. `create(path, content)`) — kept out of
    // expr.js's `FUNCTIONS` table, which backs `{expr}`/`@if`/canvas cells and
    // must stay pure. Declared before `loadDocument` runs (below) since its
    // `@on open` handler may itself call one of these.
    const effects = {
        // Writes a brand new document at `path` (resolved with the same
        // "/"-root + default-extension rules as a link) and jumps to it —
        // refuses if something is already there rather than clobbering it.
        create(path, content) {
            const target = resolveInternalLink(path);
            if (existsSync(target)) {
                showToast(`Already exists: "${path}"`);
                return;
            }
            mkdirSync(dirname(target), { recursive: true });
            writeFileSync(target, content, "utf8");
            navigateTo(target);
        },

        // Persists `value` under `key` in the current document's `.nfos`
        // sibling file, surviving across sessions (unlike `state`).
        save(key, value) {
            const storePath = storePathFor(currentPath);
            const store = readStore(storePath);
            store.set(String(key), JSON.stringify(value));
            writeStore(storePath, store);
        },

        // Reads back a value saved by `save`, or `fallback` if `key` was
        // never saved (or nothing has been saved yet for this document).
        load(key, fallback) {
            const store = readStore(storePathFor(currentPath));
            const raw = store.get(String(key));
            return raw === undefined ? fallback : JSON.parse(raw);
        },

        // Resolves a plan (see querying-reference) to matching documents, as
        // `{ title, path }` objects. Reads frontmatter only — not the full
        // parseDocument — so one malformed document body can't break a query
        // that never asked for its content. `list()` with no argument is the
        // same as `list(query())` — the empty plan, matching everything.
        list(plan = []) {
            const candidates = collectDocumentPaths(rootDir).map(absPath => {
                const { frontmatter } = parseFrontmatter(readFileSync(absPath, "utf8"));
                const relPath = relative(rootDir, absPath).split(sep).join("/");
                const title = frontmatter.title !== undefined ? String(frontmatter.title) : basename(relPath, ".nfox");
                // `fields.title` always resolves to the same fallback the
                // result's own `title` uses — otherwise filterBy(q, "title",
                // ...) would treat every untitled document as if `title`
                // were absent, unlike everywhere else `title` is shown.
                return { title, path: "/" + relPath, fields: { ...frontmatter, title } };
            });

            const selected = candidates.filter(doc => planMatches(doc.fields, plan));
            return shapeResults(plan, selected).map(({ title, path }) => ({ title, path }));
        }
    };

    function loadDocument(path) {
        docType = extname(path).toLowerCase() === ".nfo" ? "nfo" : "nfox";
        // Set before running the "open" handler below, so effects it calls
        // (create/list/save/load) see *this* document's path/dir rather
        // than whichever document was previously on screen.
        currentDir = dirname(path);
        currentPath = path;

        if (docType === "nfo") {
            nfoLines = decodeClassicNfo(readFileSync(path));
            ast = null;
            handlers = { open: [], tick: [], actions: new Map(), keys: new Map() };
            state = {};
        } else {
            const source = readFileSync(path, "utf8");
            ast = parseDocument(source);
            handlers = collectHandlers(ast.children);
            state = buildInitialState(ast);
            executeStatements(handlers.open.flat(), state, effects);
        }
    }

    loadDocument(entryPath);

    if (!screen.isInteractive()) {
        // No TTY to interact with (piped output, CI, etc.) — fall back to
        // printing a single static frame (post-`@on open`), same as the
        // static renderers.
        const output = docType === "nfo" ? nfoLines.join("\n") : renderAsAnsi(ast, { width: 80, state });
        process.stdout.write(output + "\n");
        return;
    }

    let layout = null;
    let scrollY = 0;
    let stateVersion = 0;
    let focusPos = 0; // index into layout.focusables, cycled by Tab; null when focus has been reset
    const scrollX = {}; // blockIndex -> horizontal offset, for overflowing code blocks
    let tickTimer = null;
    let toastMessage = null;
    let toastTimer = null;
    let caretVisible = true;
    let caretTimer = null;
    // Index into the currently focused input/textarea's bound value (a flat
    // string offset — for a textarea this counts through embedded "\n"s too,
    // same as the value in `state`). `null` means "not tracked yet", which
    // resolvedCaretPos() takes to mean the end of the value — the same spot
    // typing always used to land at before Left/Right could move the caret.
    // Reset to null whenever focus moves, so refocusing a field always lands
    // the caret at its end rather than wherever it was last time.
    let cursorPos = null;
    // The other end of a mouse drag-selection in the focused input/textarea
    // (a flat offset, same space as `cursorPos`) — `cursorPos` itself is the
    // live/moving end. `null` means no selection at all, which is also what
    // an equal anchor/cursorPos collapses to (see resolvedSelection): a
    // plain click (no drag) sets both to the same offset, so it reads as "no
    // selection", exactly like clicking without dragging should.
    let selectionAnchor = null;
    // The mouse gesture in progress between a "down" and its matching "up"
    // (mode names only, see handleMouseDown/handleMouseDrag/handleMouseUp):
    // null | { kind: "vscroll"|"hscroll", startOffset, startCoord[, blockIndex] }
    // | { kind: "field", focusableIndex } | { kind: "activatable", focusableIndex }.
    let mouseDrag = null;

    function bumpState() {
        stateVersion++;
    }

    function focusedFieldLength(name) {
        return String(state[name] ?? "").length;
    }

    // The focused field's current selection range, sorted and in the same
    // flat-offset space as cursorPos/selectionAnchor — undefined when there
    // isn't one (no anchor tracked, or anchor and caret have collapsed onto
    // the same offset, e.g. a plain click).
    function resolvedSelection(name) {
        if (selectionAnchor === null) return undefined;
        const caret = resolvedCaretPos(name);
        const start = Math.min(selectionAnchor, caret);
        const end = Math.max(selectionAnchor, caret);
        return start < end ? { start, end } : undefined;
    }

    function resolvedCaretPos(name) {
        const len = focusedFieldLength(name);
        return Math.max(0, Math.min(cursorPos ?? len, len));
    }

    // Left/Right move the caret within a focused input/textarea instead of
    // scrolling a focused code block — returns false (leaving the key
    // unhandled here) when nothing focused actually owns a caret, so the
    // caller can fall back to its other meaning (horizontal code-block
    // scroll). With an active selection, Left/Right collapses it to the
    // appropriate edge instead of moving relative to the caret — the usual
    // arrow-key behaviour once a selection exists.
    function moveCaret(delta) {
        const entry = focusedEntry();
        if (entry?.type !== "input" && entry?.type !== "textarea") return false;

        const selection = resolvedSelection(entry.name);
        if (selection) {
            cursorPos = delta < 0 ? selection.start : selection.end;
        } else {
            const len = focusedFieldLength(entry.name);
            cursorPos = Math.max(0, Math.min(len, resolvedCaretPos(entry.name) + delta));
        }
        selectionAnchor = null;
        resetCaretBlink();
        return true;
    }

    // Runs for the whole session (not restarted on navigation, unlike
    // tickTimer) — the caret blinks the same way regardless of which
    // document is on screen. Unref'd so a process only kept alive to wait on
    // real terminal input (or a test harness that never calls shutdown())
    // isn't held open by this alone.
    function startCaretBlink() {
        caretTimer = setInterval(() => {
            caretVisible = !caretVisible;
            render();
        }, CARET_BLINK_INTERVAL_MS);
        if (typeof caretTimer.unref === "function") caretTimer.unref();
    }

    // Forces the caret solid (reverted) and restarts its blink clock from
    // there — called on every caret move/edit, so it's always visible right
    // when you're looking for it instead of possibly mid-blink-off, and it
    // stays solid for a full interval rather than blinking off almost
    // immediately after landing.
    function resetCaretBlink() {
        caretVisible = true;
        clearInterval(caretTimer);
        startCaretBlink();
    }

    // A transient banner drawn over the last row (see render()), for
    // feedback that isn't worth interrupting navigation for — e.g. a link
    // pointing at a document that doesn't exist. Re-showing a toast restarts
    // its clock rather than stacking with the previous one.
    function showToast(message) {
        toastMessage = message;
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toastMessage = null;
            toastTimer = null;
            render();
        }, TOAST_DURATION_MS);
    }

    function startTicking() {
        if (handlers.tick.length > 0) {
            tickTimer = setInterval(() => {
                state.frame += 1;
                state.time += TICK_INTERVAL_MS;
                handlers.tick.forEach(statements => executeStatements(statements, state, effects));
                bumpState();
                render();
            }, TICK_INTERVAL_MS);
        }
    }

    // Following an internal link swaps the whole document out from under a
    // still-running session: reset every piece of view state that was
    // derived from the *previous* document (layout/scroll/focus/tick timer)
    // so nothing from it leaks into the new one.
    function navigateTo(path) {
        if (tickTimer) {
            clearInterval(tickTimer);
            tickTimer = null;
        }
        if (toastTimer) {
            clearTimeout(toastTimer);
            toastTimer = null;
        }
        toastMessage = null;

        loadDocument(path);

        layout = null;
        scrollY = 0;
        stateVersion = 0;
        focusPos = 0;
        cursorPos = null;
        selectionAnchor = null;
        mouseDrag = null;
        Object.keys(scrollX).forEach(key => delete scrollX[key]);

        startTicking();
    }

    // Root-relative ("/…") resolves against the root folder, with bare "/"
    // meaning its "index.nfox"; anything else resolves relative to whichever
    // document is currently displayed, extension-optional either way.
    function resolveInternalLink(url) {
        if (url === "/") return indexPath;
        const target = url.startsWith("/") ? join(rootDir, url.slice(1)) : resolvePath(currentDir, url);
        return withDefaultExtension(target);
    }

    function followLink(entry) {
        if (entry.external) {
            openExternal(entry.url);
            return;
        }

        const target = resolveInternalLink(entry.url);
        if (!existsSync(target)) {
            showToast(`Can't find "${entry.url}"`);
            return;
        }

        navigateTo(target);
    }

    function availableWidth(columns) {
        return Math.max(1, columns - 1); // 1 column reserved for the vertical scrollbar gutter
    }

    function entryAt(focusables) {
        if (focusPos === null || !focusables.length) return null;
        return focusables[focusPos % focusables.length];
    }

    function focusFor(focusables) {
        const entry = entryAt(focusables);
        if (entry?.type === "input") return { input: entry.name, caretVisible, caretPos: resolvedCaretPos(entry.name), selection: resolvedSelection(entry.name) };
        if (entry?.type === "textarea") return { textarea: entry.name, caretVisible, caretPos: resolvedCaretPos(entry.name), selection: resolvedSelection(entry.name) };
        if (entry?.type === "action") return { action: entry.id };
        if (entry?.type === "link") return { link: { blockIndex: entry.blockIndex, node: entry.node } };
        return {};
    }

    function focusedEntry() {
        return entryAt(layout ? layout.focusables : []);
    }

    // A block is "visible" when any of its lines fall within the current
    // vertical viewport [scrollY, scrollY + rows) — partial overlap counts.
    function isBlockVisible(block, rows) {
        return !!block && block.firstLine < scrollY + rows && block.lastLine >= scrollY;
    }

    // Landing spot for Tab/Shift-Tab when focus had been reset: prefer the
    // first (Tab) or last (Shift-Tab) focusable that's *currently on screen*
    // — top-left-most / bottom-right-most among what the user can actually
    // see — rather than the first/last in the whole document. If nothing
    // focusable is on screen at all, fall back to the nearest one in the
    // direction of travel (wrapping to the opposite end of the document if
    // the viewport is past every focusable), and let scrollToFocused bring
    // it into view.
    function resetJumpTarget(entries, direction, rows) {
        const visibleIndexes = entries
            .map((entry, index) => (isBlockVisible(layout.blocks[entry.blockIndex], rows) ? index : -1))
            .filter(index => index !== -1);

        if (visibleIndexes.length) return direction > 0 ? visibleIndexes[0] : visibleIndexes[visibleIndexes.length - 1];

        if (direction > 0) {
            const next = entries.findIndex(entry => layout.blocks[entry.blockIndex].firstLine >= scrollY + rows);
            return next === -1 ? 0 : next;
        }

        for (let i = entries.length - 1; i >= 0; i--) {
            if (layout.blocks[entries[i].blockIndex].lastLine < scrollY) return i;
        }
        return entries.length - 1;
    }

    function cycleFocus(direction) {
        ensureLayout();
        const entries = layout.focusables;
        if (!entries.length) return;

        const { rows } = screen.size();
        focusPos = focusPos === null
            ? resetJumpTarget(entries, direction, rows)
            : (focusPos + direction + entries.length) % entries.length;
        cursorPos = null;
        selectionAnchor = null;
        scrollToFocused();
    }

    // Keeps the just-focused widget on screen: scrolls up if it starts
    // above the viewport, down if it ends below. Rebuilds the layout first
    // since block line ranges are only valid for the current focusPos.
    function scrollToFocused() {
        ensureLayout();
        const entry = entryAt(layout.focusables);
        if (!entry) return;

        const block = layout.blocks[entry.blockIndex];
        if (!block) return;

        const { rows } = screen.size();
        if (block.firstLine < scrollY) scrollY = block.firstLine;
        else if (block.lastLine >= scrollY + rows) scrollY = Math.max(0, block.lastLine - rows + 1);
    }

    // Called whenever scrolling or a resize may have moved the currently
    // focused widget off screen without the user having navigated focus
    // themselves — in that case focus is reset (cleared) rather than left
    // highlighting something the user can no longer see.
    function resetFocusIfOutOfView() {
        if (focusPos === null || !layout) return;

        const entry = entryAt(layout.focusables);
        if (!entry) return;

        const { rows } = screen.size();
        if (!isBlockVisible(layout.blocks[entry.blockIndex], rows)) {
            focusPos = null;
            cursorPos = null;
        }
    }

    function clampHorizontalState() {
        layout.blocks.forEach((block, i) => {
            if (block.scrollable) {
                scrollX[i] = clampScroll({ contentSize: block.contentWidth, viewportSize: block.viewportWidth, offset: scrollX[i] || 0 });
            }
        });
    }

    // Which entry is focused depends on `layout.focusables`, which is itself
    // an output of buildLayout — so on the very first build (or whenever the
    // set of focusables shifts) there's no layout yet to derive `focus` from.
    // A cheap discovery pass (focus-less) resolves that before the real
    // build, so even the first frame highlights the right widget instead of
    // only picking it up on the next rebuild.
    function ensureLayout() {
        const width = availableWidth(screen.size().columns);
        if (!layout || layout.builtForWidth !== width || layout.builtForStateVersion !== stateVersion || layout.builtForFocusPos !== focusPos || layout.builtForCaretVisible !== caretVisible || layout.builtForCursorPos !== cursorPos) {
            if (docType === "nfo") {
                layout = buildNfoLayout(nfoLines, width);
            } else {
                const discovery = buildLayout(ast, width, state, {});
                layout = buildLayout(ast, width, state, focusFor(discovery.focusables));
            }
            layout.builtForWidth = width;
            layout.builtForStateVersion = stateVersion;
            layout.builtForFocusPos = focusPos;
            layout.builtForCaretVisible = caretVisible;
            layout.builtForCursorPos = cursorPos;
            clampHorizontalState();
        }
        return width;
    }

    // `blockIndex` may name a block nested inside a quote, whose usable
    // width (block.viewportWidth) is narrower than the full document width —
    // the scrollbar track must match that, not the outer viewport. Drawn in
    // the theme's "scrollbar-focus" colour while this block is the Tab-focused
    // scroll target, "scrollbar" otherwise, so a focused overflowing block is
    // easy to spot before you even start scrolling it.
    function renderScrollbarLine(blockIndex) {
        const block = layout.blocks[blockIndex];
        const bar = computeScrollbar({ contentSize: block.contentWidth, viewportSize: block.viewportWidth, offset: scrollX[blockIndex] || 0 });
        const focused = focusedEntry()?.type === "scroll" && focusedEntry().blockIndex === blockIndex;
        const style = focused ? block.scrollbarFocusStyle : block.scrollbarStyle;
        return style + (renderHorizontalScrollbar(bar) || "") + styles.RESET;
    }

    // A line's `prefix` (the quote-marker gutter it's nested under, if any)
    // is never clipped — only the scrollable content after it moves when
    // scrolling horizontally.
    function renderLine(lineIndex) {
        const line = layout.lines[lineIndex];
        if (!line) return "";

        const prefix = line.prefix || "";

        if (line.horizontalScrollbarFor !== undefined) {
            return prefix + renderScrollbarLine(line.horizontalScrollbarFor);
        }

        const blockIndex = layout.lineBlocks[lineIndex];
        const block = layout.blocks[blockIndex];
        return block && block.scrollable
            ? prefix + clip(line.text, scrollX[blockIndex] || 0, block.viewportWidth)
            : prefix + line.text;
    }

    function render() {
        const width = ensureLayout();
        const { rows } = screen.size();

        scrollY = clampScroll({ contentSize: layout.height, viewportSize: rows, offset: scrollY });
        resetFocusIfOutOfView();
        const verticalBar = computeScrollbar({ contentSize: layout.height, viewportSize: rows, offset: scrollY });
        // A background-filled space, not a "█" glyph, for the thumb: a
        // terminal with extra line spacing leaves a visible seam between
        // stacked block glyphs, but a cell's background fill covers that
        // spacing too, so consecutive thumb rows read as one solid bar.
        const verticalThumb = renderVerticalScrollbar(verticalBar, { thumbChar: styles.GRAY_BG + " " + styles.RESET, trackChar: styles.GRAY + "│" + styles.RESET });

        const outputLines = [];
        for (let row = 0; row < rows; row++) {
            const text = renderLine(scrollY + row);
            const padding = " ".repeat(Math.max(0, width - visibleLength(text)));
            const gutter = verticalThumb ? verticalThumb[row] : " ";
            outputLines.push(text + padding + gutter);
        }

        if (toastMessage) {
            const columns = width + 1; // full row width, including the scrollbar gutter column
            const label = clip(` ${toastMessage} `, 0, columns);
            const padding = " ".repeat(Math.max(0, columns - visibleLength(label)));
            outputLines[rows - 1] = styles.REVERSE + label + padding + styles.RESET;
        }

        screen.draw(outputLines);
    }

    function scrollHorizontal(delta) {
        const entry = focusedEntry();
        if (!entry || entry.type !== "scroll") return;

        ensureLayout();
        const block = layout.blocks[entry.blockIndex];
        scrollX[entry.blockIndex] = clampScroll({
            contentSize: block.contentWidth,
            viewportSize: block.viewportWidth,
            offset: (scrollX[entry.blockIndex] || 0) + delta
        });
    }

    // Handles whatever doesn't have a fixed key binding: text entry into a
    // focused input/textarea, activating a focused action on Enter, and any
    // `@on key:<key>` handler. Returns whether the key was consumed (and a
    // re-render is warranted).
    function handleWidgetKey(key) {
        const entry = focusedEntry();

        if (entry?.type === "input" || entry?.type === "textarea") {
            // An active selection is consumed by the very next edit, same as
            // any standard text field: backspace just removes it, typing (or
            // Enter, in a textarea) replaces it — so both start from the
            // value/caret position *after* that removal rather than the raw
            // resolvedCaretPos, which still points at wherever the caret
            // happens to sit within (or at either edge of) the selection.
            const selection = resolvedSelection(entry.name);
            selectionAnchor = null;
            const rawValue = String(state[entry.name] ?? "");
            const value = selection ? rawValue.slice(0, selection.start) + rawValue.slice(selection.end) : rawValue;
            const pos = selection ? selection.start : resolvedCaretPos(entry.name);

            if (key === "backspace") {
                if (selection) {
                    state[entry.name] = value;
                    cursorPos = pos;
                    resetCaretBlink();
                    bumpState();
                } else if (pos > 0) {
                    state[entry.name] = value.slice(0, pos - 1) + value.slice(pos);
                    cursorPos = pos - 1;
                    resetCaretBlink();
                    bumpState();
                }
                return true;
            }
            if (key === "enter" && entry.type === "textarea") {
                state[entry.name] = value.slice(0, pos) + "\n" + value.slice(pos);
                cursorPos = pos + 1;
                resetCaretBlink();
                bumpState();
                return true;
            }
            if (key.length === 1) {
                state[entry.name] = value.slice(0, pos) + key + value.slice(pos);
                cursorPos = pos + 1;
                resetCaretBlink();
                bumpState();
                return true;
            }
        }

        if (entry?.type === "action" && key === "enter") {
            executeStatements(handlers.actions.get(entry.id) ?? [], state, effects);
            bumpState();
            return true;
        }

        if (entry?.type === "link" && key === "enter") {
            followLink(entry);
            return true;
        }

        if (handlers.keys.has(key)) {
            executeStatements(handlers.keys.get(key), state, effects);
            bumpState();
            return true;
        }

        return false;
    }

    // Mousedown resolves the click via hitTest (see hit-test.js) and either
    // starts a drag gesture (scrollbar thumb, field selection) that
    // subsequent "drag" events continue, fires a one-shot page-jump (track
    // click outside the thumb), or just moves focus/caret in place. Clicking
    // anywhere hitTest can't resolve to something interactive clears focus,
    // same as Escape backing out of a widget — there's nothing to leave
    // highlighted once the user has clicked elsewhere.
    function handleMouseDown(event, rows, width) {
        const hit = hitTest(layout, { scrollY, scrollX, rows, width, row: event.y, col: event.x }, state);
        mouseDrag = null;

        if (!hit) {
            focusPos = null;
            cursorPos = null;
            selectionAnchor = null;
            return;
        }

        if (hit.kind === "vscrollbar") {
            if (hit.part === "thumb") mouseDrag = { kind: "vscroll", startOffset: scrollY, startCoord: event.y };
            else scrollY += hit.part === "before" ? -rows : rows;
            return;
        }

        if (hit.kind === "hscrollbar") {
            const block = layout.blocks[hit.blockIndex];
            const current = scrollX[hit.blockIndex] || 0;
            if (hit.part === "thumb") {
                mouseDrag = { kind: "hscroll", blockIndex: hit.blockIndex, startOffset: current, startCoord: event.x };
            } else {
                scrollX[hit.blockIndex] = clampScroll({
                    contentSize: block.contentWidth,
                    viewportSize: block.viewportWidth,
                    offset: current + (hit.part === "before" ? -block.viewportWidth : block.viewportWidth)
                });
            }
            return;
        }

        if (hit.kind === "scroll") {
            focusPos = hit.focusableIndex;
            cursorPos = null;
            selectionAnchor = null;
            return;
        }

        // hit.kind === "focusable"
        focusPos = hit.focusableIndex;
        const entry = layout.focusables[hit.focusableIndex];

        if (entry.type === "input" || entry.type === "textarea") {
            // Anchor and caret start equal (no selection yet, see
            // selectionAnchor's own comment) — a plain click with no drag
            // leaves them that way; dragging is what pulls them apart.
            cursorPos = hit.caretOffset;
            selectionAnchor = hit.caretOffset;
            mouseDrag = { kind: "field", focusableIndex: hit.focusableIndex };
            resetCaretBlink();
        } else {
            cursorPos = null;
            selectionAnchor = null;
            mouseDrag = { kind: "activatable", focusableIndex: hit.focusableIndex };
        }
    }

    // Continues whatever gesture handleMouseDown started, called once per
    // "drag" (motion-while-a-button-is-held) event.
    function handleMouseDrag(event, rows, width) {
        if (!mouseDrag) return;

        if (mouseDrag.kind === "vscroll") {
            scrollY = Math.round(offsetForDrag({
                contentSize: layout.height, viewportSize: rows,
                startOffset: mouseDrag.startOffset, deltaCells: event.y - mouseDrag.startCoord
            }));
            return;
        }

        if (mouseDrag.kind === "hscroll") {
            const block = layout.blocks[mouseDrag.blockIndex];
            scrollX[mouseDrag.blockIndex] = Math.round(offsetForDrag({
                contentSize: block.contentWidth, viewportSize: block.viewportWidth,
                startOffset: mouseDrag.startOffset, deltaCells: event.x - mouseDrag.startCoord
            }));
            return;
        }

        if (mouseDrag.kind === "field") {
            // Re-resolving via hitTest (rather than tracking a raw column
            // delta) keeps the drag correct across a textarea's line
            // boundaries; if the pointer strays off the field entirely
            // (into another widget, a scrollbar, blank space), cursorPos
            // just stays wherever it last validly landed instead of
            // jumping to whatever else is under the pointer.
            const hit = hitTest(layout, { scrollY, scrollX, rows, width, row: event.y, col: event.x }, state);
            if (hit?.kind === "focusable" && hit.focusableIndex === mouseDrag.focusableIndex && hit.caretOffset !== undefined)
                cursorPos = hit.caretOffset;
        }
    }

    // Ends whatever gesture handleMouseDown started. A scrollbar drag simply
    // stops (its offset is already committed to scrollY/scrollX). A field
    // drag, if it actually produced a non-empty selection, copies the
    // selected text out to the system clipboard — mouse mode (see MOUSE_ON
    // in screen.js) takes over the terminal's own click-drag-to-copy, so
    // this is what replaces it. An "activatable" (link/action) only fires
    // its effect here, and only if the release landed back on the exact
    // same focusable the press did — a press that drags away and releases
    // elsewhere is a cancelled click, not an activation, same convention
    // most UIs use.
    function handleMouseUp(event, rows, width) {
        if (mouseDrag?.kind === "field") {
            const entry = layout.focusables[mouseDrag.focusableIndex];
            const selection = resolvedSelection(entry.name);
            if (selection) {
                const value = String(state[entry.name] ?? "");
                writeClipboard(value.slice(selection.start, selection.end));
            }
        } else if (mouseDrag?.kind === "activatable") {
            const hit = hitTest(layout, { scrollY, scrollX, rows, width, row: event.y, col: event.x }, state);
            if (hit?.kind === "focusable" && hit.focusableIndex === mouseDrag.focusableIndex) {
                const entry = layout.focusables[hit.focusableIndex];
                if (entry.type === "action") {
                    executeStatements(handlers.actions.get(entry.id) ?? [], state, effects);
                    bumpState();
                } else if (entry.type === "link") {
                    followLink(entry);
                }
            }
        }

        mouseDrag = null;
    }

    function shutdown() {
        if (tickTimer) clearInterval(tickTimer);
        if (toastTimer) clearTimeout(toastTimer);
        if (caretTimer) clearInterval(caretTimer);
        screen.close();
        process.exit(0);
    }

    screen.onKey(key => {
        const { rows } = screen.size();
        switch (key) {
            case "up": scrollY -= 1; break;
            case "down": scrollY += 1; break;
            case "pageup": scrollY -= rows; break;
            case "pagedown": scrollY += rows; break;
            case "home": scrollY = 0; break;
            case "end": scrollY = layout ? layout.height : 0; break;
            case "left": if (!moveCaret(-1)) scrollHorizontal(-HORIZONTAL_SCROLL_STEP); break;
            case "right": if (!moveCaret(1)) scrollHorizontal(HORIZONTAL_SCROLL_STEP); break;
            case "tab": cycleFocus(1); break;
            case "shift-tab": cycleFocus(-1); break;
            case "q":
            case "ctrl-c":
            case "escape":
                shutdown();
                return;
            default:
                if (!handleWidgetKey(key)) return;
        }
        render();
    });

    screen.onMouse(event => {
        const width = ensureLayout();
        const { rows } = screen.size();

        if (event.action === "wheel") scrollY += event.button === "wheel-up" ? -WHEEL_SCROLL_STEP : WHEEL_SCROLL_STEP;
        else if (event.action === "down") handleMouseDown(event, rows, width);
        else if (event.action === "drag") handleMouseDrag(event, rows, width);
        else if (event.action === "up") handleMouseUp(event, rows, width);

        render();
    });

    screen.onResize(() => {
        layout = null;
        render();
    });

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);

    startTicking();
    startCaretBlink();

    screen.open();
    render();
}

const invokedDirectly = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;

if (invokedDirectly) {
    const filePath = process.argv[2];
    if (!filePath) {
        console.error("Usage: node src/cli-runtime.js <file.nfox|file.nfo>");
        process.exit(1);
    }
    runCli(filePath);
}
