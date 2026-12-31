/* nfox 1
description: a small tool that writes the text of a page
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
········································
········································
 ¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬¬

 [open] [save] [new] [play] [undo]  ↑ ↓

*/
// A small tool that writes the text of a page.
const [WIDE, HIGH] = [40, 22]
const EMPTY = "/* nfox 1 */\n/* drawing\n\n  hello\n\n*/\nink(\"hello\", 14)\n"

// A number that changes when the text does: it tells whether another tool changed the page meanwhile
const sum = text => {
    let n = 0
    for (let i = 0; i < text.length; i++) n = (n * 31 + text.charCodeAt(i)) | 0
    return n
}

// The page that was open the last time is given again. What was not saved comes back, if it was about this page.
const draft = file.text === null || (memory.of === file.name && !memory.same) ? memory.draft : undefined
const field = { text: draft ?? file.text ?? EMPTY, lines: true }
field.caret = field.anchor = Math.min(memory.caret ?? 0, field.text.length)
let lines, starts, colours   // the text line by line, where each line starts, and a colour for each character
let seen = null              // the text that these three are about
let [left, top] = [0, 0]     // the first character that is seen
let [line, column] = [0, 0]  // where the caret is
let caret = -1
let saved = file.text        // the text of the file, as nfox gave it last
let base = draft !== undefined ? memory.base : saved === null ? undefined : sum(saved)   // the one that the changes started from
let note = draft !== undefined && saved !== null && base !== sum(saved) ? "the page changed since: open it again" : ""
let past = []                // what undo gives back, the last one at the end
let noted = -1e9

const names = "show ink touch drag every palette cursor audio button file pages keyboard memory query drawing chars"
const words = "const let var function return if else for while do of in new null true false undefined await async break continue switch case default throw try catch"
const kinds = new Map()
for (const name of names.split(" ")) kinds.set(name, 14)
for (const word of words.split(" ")) kinds.set(word, 11)

const read = text => {
    seen = text
    lines = text.split("\n")
    starts = [0]
    for (const one of lines) starts.push(starts.at(-1) + one.length + 1)
    colours = new Uint8Array(text.length + 1).fill(7)
    const tokens = /\/\*[^]*?\*\/|\/\/.*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[^]|[^`\\])*`|\b\d[\w.]*|\b[a-z]\w*/gi
    for (let token; token = tokens.exec(text);) {
        const [found] = token
        // The drawing keeps its own grey.
        const colour = /^\/\* drawing\n/.test(found) ? 0 : /^\/[/*]/.test(found) ? 3 : /^["'`]/.test(found) ? 10 : /^\d/.test(found) ? 12 : kinds.get(found)
        if (colour) colours.fill(colour, token.index, token.index + found.length)
    }
}

const clamp = (value, least, most) => Math.max(least, Math.min(most, value))

// The text is still there the next time, when it is not too long to be kept
const keep = () => {
    memory.draft = JSON.stringify(field.text).length < 15000 ? field.text : undefined
    memory.caret = field.caret
    memory.of = file.name
    memory.same = field.text === saved
    memory.base = base
}
every(4000, keep)

// Before each picture: what was typed since the last one
every(64, t => {
    if (file.text !== saved) {
        // nfox writes a page its own way, with the maps at the end: the caret follows its line.
        saved = file.text
        const place = saved.lastIndexOf(lines[line])
        field.text = saved
        field.caret = field.anchor = place < 0 ? Math.min(caret, saved.length) : place + column
        read(saved)
        ;[caret, note] = [-1, ""]
        base = sum(saved)
        keep()
    }
    if (field.text !== seen) {
        if (seen !== null && t - noted > 8000) {
            past.push(seen)
            if (past.length > 30) past.shift()
        }
        if (seen !== null) {
            noted = t
            note = ""
        }
        read(field.text)
        caret = -1
    }
    if (field.caret === caret) return
    caret = field.caret
    line = 0
    while (line < lines.length - 1 && starts[line + 1] <= caret) line++
    column = caret - starts[line]
    top = clamp(top, line - HIGH + 1, line)
    left = clamp(left, column - WIDE + 1, column)
    if (column < WIDE) left = 0
})

show("·", (t, x, y) => {
    const [row, at] = [y + top, x + left]
    if (row >= lines.length) return [" ", 7]
    const place = starts[row] + at
    const inside = at <= lines[row].length
    const char = lines[row][at] ?? " "
    const used = keyboard.field === field
    const [first, end] = [Math.min(field.caret, field.anchor), Math.max(field.caret, field.anchor)]
    if (used && inside && first < end && place >= first && place < end) return [char, 15 + 16]
    if (inside && place === caret && (!used || !(t & 2048))) return [char, used ? 0x70 : 0x87]
    return [char, inside ? colours[place] : 7]
})

touch("·", (t, x, y) => {
    const row = Math.min(y + top, lines.length - 1)
    field.caret = field.anchor = starts[row] + Math.min(x + left, lines[row].length)
    keyboard.open(field)
})

show("¬".repeat(38), () => note || `${file.name ?? "a new page"}   line ${line + 1} of ${lines.length}, column ${column + 1}`)
ink("¬", 8)

const change = text => {
    past.push(field.text)
    field.text = text
    field.caret = field.anchor = 0
    ;[left, top, note] = [0, 0, ""]
}

touch("[open]", () => { file.open() })
file.onOpen = () => {
    saved = file.text
    base = sum(saved)
    change(saved)
    keep()
}
touch("[save]", () => { file.save(field.text) })
touch("[new]", () => change(EMPTY))
touch("[play]", () => {
    if (file.name !== null && saved === field.text) return `/${file.name}`
    note = "save it first"
})
touch("[undo]", () => {
    if (past.length === 0) return
    const { caret } = field
    field.text = seen = past.pop()
    read(seen)
    field.caret = field.anchor = Math.min(caret, seen.length)
})
touch("↑", () => { top = Math.max(0, top - HIGH + 2) })
touch("↓", () => { top = Math.max(0, Math.min(lines.length - 2, top + HIGH - 2)) })
for (const name of ["[open]", "[save]", "[new]", "[play]", "[undo]", "↑", "↓"]) ink(name, 15)
