/* nfox 1
description: a small tool that draws the characters of a page, and their colours
*/
/* drawing
········································
········································
········································
········································
········································
········································
········································
········································
········································
········································
········································
········································
········································
········································
········································
········································
········································
········································
········································
········································
 ¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬
 ink    ¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢¢
 paper  ££££££££££££££££££££££££££££££££
 [char] §§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§§

 [pen] [tint] [fill] [pick] [text]

 [open] [save] [new] [undo]  ← ↑ ↓ →

*/
// A small tool that draws the characters of a page, and their colours. Its code is left as it is.
const [WIDE, HIGH] = [40, 20]
const CHOSEN = 14 + 16 * 1
const EMPTY = "/* nfox 1 */\n/* drawing\n" + "\n".repeat(23) + "*/\n"
const START = "█▓▒░▄▀▌▐■─│┌┐└┘├┤┬┴┼═║╔╗╚╝•*/\\_ "

let page            // chars, inks and papers, line by line, and the lines before and after the drawing
let mode = "pen"
let [char, front, back] = ["█", 7, 0]
let [left, top] = [0, 0]     // the first cell of the page that is seen
let [px, py] = [0, 0]        // the last cell touched
let choosing = false         // whether all the characters are shown
let note = ""
let done = []                // what undo takes back, the last one at the end
let changed = false          // since the last time it was kept
let edited = false           // since the page was opened or saved
let last = null

// Reading and writing the text of a page. The first lines of these comments are cut here: nfox would take them for real ones.
const DRAWING = "/" + "* drawing"
const INK = "/" + "* ink"
const PAPER = "/" + "* paper"

const read = text => {
    const lines = text.replace(/\n$/, "").split("\n")
    const start = lines.indexOf(DRAWING)
    const end = lines.indexOf("*/", start)
    if (!/^\/\* nfox 1( \*\/)?$/.test(lines[0]) || start < 0 || end < 0) return null
    const result = { before: lines.slice(0, start), chars: lines.slice(start + 1, end).map(line => Array.from(line.replaceAll("*∕", "*/"))), inks: [], papers: [], code: [] }
    for (let i = end + 1; i < lines.length; i++) {
        const map = lines[i] === INK ? result.inks : lines[i] === PAPER ? result.papers : null
        if (!map) {
            result.code.push(lines[i])
            continue
        }
        for (let y = 0; ++i < lines.length; y++) {
            const [line, ...rest] = lines[i].split("*/")
            map[y] ??= []
            Array.from(line).forEach((digit, x) => { if (digit !== " ") map[y][x] = parseInt(digit, 16) })
            if (rest.length === 0) continue
            if (rest.join("*/").trim() !== "") result.code.push(rest.join("*/"))
            break
        }
    }
    return result
}

const map = (name, cells, plain) => {
    const lines = Array.from({ length: page.chars.length }, (_, y) =>
        Array.from(cells[y] ?? [], colour => (colour ?? plain) === plain ? " " : colour.toString(16)).join("").trimEnd())
    while (lines.at(-1) === "") lines.pop()
    return lines.length ? [name, ...lines, "*/"] : []
}

const write = () => {
    const drawing = page.chars.map(line => Array.from(line, one => one ?? " ").join("").replaceAll("*/", "*∕"))
    return [...page.before, DRAWING, ...drawing, "*/", ...page.code, ...map(INK, page.inks, 7), ...map(PAPER, page.papers, 0), ""].join("\n")
}

const open = text => {
    const next = read(text)
    if (!next) {
        note = "this page has a mistake: see code"
        return false
    }
    page = next
    ;[left, top, note, done, choosing] = [0, 0, "", [], false]
    return true
}

// A number that changes when the text does: it tells whether another tool changed the page meanwhile
const sum = text => {
    let n = 0
    for (let i = 0; i < text.length; i++) n = (n * 31 + text.charCodeAt(i)) | 0
    return n
}

// The page that was open the last time is given again. What was not saved comes back, if it was about this page.
let saved = file.text        // the text of the file, as nfox gave it last
let [of, base] = [memory.of ?? null, memory.base]   // the page that is drawn, and the text that the changes started from
const follow = () => {
    [of, base, edited] = [file.name, sum(saved), false]
    keepDraft()
}
const keepDraft = () => {
    const text = write()
    memory.draft = JSON.stringify(text).length < 15000 ? text : undefined
    Object.assign(memory, { of, base, same: !edited })
    changed = false
}
const unsaved = memory.draft !== undefined && (saved === null || (of === file.name && !memory.same))
if (!unsaved && saved !== null && open(saved)) follow()
else {
    const problem = note
    if (!open(memory.draft ?? EMPTY)) open(EMPTY)
    edited = !memory.same
    note = problem || (saved !== null && base !== sum(saved) ? "the page changed since: open it again" : "")
}

// The cells
const width = () => Math.max(WIDE, ...page.chars.map(line => line.length))
const at = (x, y) => [page.chars[y]?.[x] ?? " ", page.inks[y]?.[x] ?? 7, page.papers[y]?.[x] ?? 0]

const put = (x, y, [one, i, p]) => {
    if (x < 0 || x > 199 || y < 0 || y > 999) return
    while (page.chars.length <= y) page.chars.push([])
    done.at(-1)?.cells?.push([x, y, at(x, y)])
    page.chars[y][x] = one
    ;(page.inks[y] ??= [])[x] = i
    ;(page.papers[y] ??= [])[x] = p
    changed = edited = true
}
const begin = () => {
    done.push({ cells: [] })
    if (done.length > 100) done.shift()
}

const fill = (x, y) => {
    const same = at(x, y).join()
    if (same === [char, front, back].join()) return
    const [w, h] = [width(), page.chars.length]
    const next = [[x, y]]
    while (next.length > 0) {
        const [a, b] = next.pop()
        if (a < 0 || a >= w || b < 0 || b >= h || at(a, b).join() !== same) continue
        put(a, b, [char, front, back])
        next.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1])
    }
}

const keep = one => {
    char = one
    const recent = memory.recent ?? START
    if (!recent.includes(one)) memory.recent = (one + recent).slice(0, 32)
}

// All the characters, in place of the drawing: 32 on a line, one line out of two
const charAt = (x, y) => x >= 4 && x < 36 && y >= 2 && y < 18 && y % 2 === 0 ? chars[(y / 2 - 1) * 32 + x - 4] : null

const paint = (t, x, y, first) => {
    if (choosing) {
        const one = first && (charAt(x, y) ?? charAt(x, y - 1))
        if (one) keep(one)
        if (first) choosing = false
        last = null
        return
    }
    if (first) {
        last = true
        begin()
    }
    if (!last || y >= HIGH || x < 0 || x >= WIDE || y < 0) return
    ;[px, py] = [x + left, y + top]
    const [one, i, p] = at(px, py)
    if (mode === "pen") put(px, py, [char, front, back])
    if (mode === "tint") put(px, py, [one, front, back])
    if (mode === "fill" && first) fill(px, py)
    if (mode === "pick") {
        keep(one)
        ;[front, back] = [i, p]
    }
}

// Words are typed over the drawing, and are put in it once the keyboard is closed
const words = { text: "", lines: true, x: 0, y: 0 }
const typed = (x, y) => {
    const line = words.text ? words.text.split("\n")[y - words.y] : undefined
    return x >= words.x ? line?.[x - words.x] : undefined
}
const settle = () => {
    if (words.text === "") return
    begin()
    words.text.split("\n").forEach((line, i) => Array.from(line).forEach((one, j) => put(words.x + j, words.y + i, [one, front, back])))
    words.text = ""
}
const type = (t, x, y) => {
    settle()
    ;[px, py] = [x + left, y + top]
    Object.assign(words, { text: "", x: px, y: py })
    keyboard.open(words)
}

const choose = name => () => {
    settle()
    mode = name
    choosing = false
    keyboard.close()
    drag("·", name === "text" ? null : paint)
    touch("·", name === "text" ? type : null)
}
drag("·", paint)
for (const name of ["pen", "tint", "fill", "pick", "text"]) {
    touch(`[${name}]`, choose(name))
    ink(`[${name}]`, () => mode === name && !choosing ? 0x70 : 15)
}

show("·", (t, x, y) => {
    if (choosing) {
        const one = charAt(x, y)
        return one ? [one, one === char ? CHOSEN : 7] : [" ", 7]
    }
    const [a, b] = [x + left, y + top]
    const one = typed(a, b)
    if (one !== undefined) return [one, front + 16 * back]
    if (keyboard.field === words && b === words.y + words.text.split("\n").length - 1 && a === words.x + words.text.split("\n").at(-1).length)
        return ["_", 15]
    if (b >= page.chars.length || a >= 200) return ["·", 8]
    const [shown, i, p] = at(a, b)
    // A few dots say where an empty page is.
    if (shown === " " && p === 0 && a % 13 === 0 && b % 4 === 0) return ["∙", 8]
    return [shown, i + 16 * p]
})

show("¬".repeat(38), () => note || `${file.name ?? "a new page"}   column ${px + 1}, line ${py + 1}`)
ink("¬", 8)

// Colours and characters
const swatch = (x, chosen) => {
    const n = (x - 8) >> 1
    return [n === chosen ? "►◄"[x % 2] : " ", 16 * n + (n > 6 && n !== 8 ? 0 : 15)]
}
show("¢", (t, x) => swatch(x, front))
show("£", (t, x) => swatch(x, back))
touch("¢", (t, x) => { front = (x - 8) >> 1 })
touch("£", (t, x) => { back = (x - 8) >> 1 })
show("§", (t, x) => {
    const one = (memory.recent ?? START)[x - 8] ?? " "
    return [one, one === char ? CHOSEN : 7]
})
touch("§", (t, x) => { char = (memory.recent ?? START)[x - 8] ?? " " })
touch("[char]", () => {
    settle()
    choosing = !choosing
    drag("·", paint)
    touch("·", null)
    if (mode === "text") mode = "pen"
})
ink("[char]", () => choosing ? 0x70 : 15)

// The page
touch("[open]", () => { file.open() })
file.onOpen = () => {
    words.text = ""
    saved = file.text
    if (open(saved)) follow()
}
touch("[save]", () => {
    settle()
    file.save(write())
})
touch("[new]", () => {
    settle()
    done.push({ page })
    page = read(EMPTY)
    ;[left, top, changed, edited] = [0, 0, true, true]
})
touch("[undo]", () => {
    settle()
    const step = done.pop()
    if (step?.page) page = step.page
    const before = done
    done = []
    for (const [x, y, cell] of step?.cells?.reverse() ?? []) put(x, y, cell)
    done = before
    changed = edited = true
})
for (const name of ["[open]", "[save]", "[new]", "[undo]"]) ink(name, 15)

const move = (x, y) => () => {
    left = Math.max(0, Math.min(200 - WIDE, left + x))
    top = Math.max(0, Math.min(1000 - HIGH, top + y))
}
touch("←", move(-10, 0))
touch("→", move(10, 0))
touch("↑", move(0, -5))
touch("↓", move(0, 5))
for (const arrow of "←↑↓→") ink(arrow, 15)

// The drawing is still there the next time, when it is not too long to be kept
every(4000, () => {
    if (keyboard.field !== words) settle()
    if (changed) keepDraft()
})

// The page was saved
every(64, () => {
    if (file.text === saved) return
    saved = file.text
    follow()
})
