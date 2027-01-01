# What the code of a page can do

This file says which names a page has, what they do, and which JavaScript runs. [`format.md`](format.md) says how the text of a page is read, and [`screen.md`](screen.md) how characters, colours and sound come out. [`platform.md`](platform.md) says how to use these files. The file of types (T14) describes the same names for editors.

## The idea

A page is a drawing, and code that brings it to life. The code points at a piece of the drawing by writing it between quotes, and says what to do with it:

```js
/* nfox 1 */
/* drawing
 score: ###   [ +1 ]
*/
let n = 41

show("###", () => n)
ink("###", 14)
touch("[ +1 ]", () => { n++ })
```

It shows this, with `41` in yellow, then `42` once `[ +1 ]` is touched:

```
 score:  41   [ +1 ]
```

- `show`, `ink` and `touch` ask something of nfox, about a **key**: a piece of the drawing, as it is **written in the file**. nfox looks for it there, never in what is on screen. So `show("###", …)` still works once `###` shows `41`, and `show("41", …)` does nothing.
- What follows the key says what to show, which colour to give, or what to do, **everywhere the key is** in the drawing. It is a value, or a function: nfox calls those of `show` and `ink` again for each picture, and those of `touch` when it happens.
- To read the drawing, there is `drawing`: `drawing[0][1]` is `"s"`, on line 0, column 1. It too is the drawing of the file. A page cannot read what is on screen: it keeps what it needs in its own variables, like `n` here.

The form of a name says what it is for:

| Form | What it is for | Names |
| --- | --- | --- |
| called | asks something of nfox | `show()`, `ink()`, `touch()`, `drag()`, `every()`, `cursor.type()`, `file.open()`… |
| `on…`, set by the page | a function that nfox calls when something happens | `file.onOpen`, `onEnter` of a field |
| read | what nfox tells the page | `drawing`, `chars`, `button`, `query`, `file.text`, `keyboard.field`… |
| filled by the page | what nfox reads | `audio`, `palette`, `memory`, `cursor.speed`, and the field that is typed in |

- **N66** A name of the API follows this table, and so does any name added later.

## All the names

| Name | Kind | Use |
| --- | --- | --- |
| `show`, `ink` | functions | what is shown in place of a key, and in which colour |
| `touch`, `drag` | functions | what happens when a key is touched, or when a finger goes over the page from there |
| `every` | function | what happens as time passes |
| `palette` | object to fill | what the sixteen colours look like |
| `audio` | function, given by the page | sound |
| `button` | object, read only | six buttons |
| `cursor` | object | writing step by step |
| `file` | object | another page, for a tool |
| `keyboard` | object | typing |
| `memory` | object | what is kept for the next time |
| `query` | object, read only | what the link says |
| `pages` | object | looking for other pages: see [`proposal/search.md`](proposal/search.md), not coded yet |
| `drawing` | list of texts, read only | the drawing, as it is in the file |
| `chars` | text, read only | the 256 characters |

- **N1** These sixteen names, and those of "JavaScript" below, are all that a page finds. Everything else is `undefined`.
- **N2** A page can declare one of these names for itself, as in `const chars = "mine"`. It then loses what the name gave. Without a declaration, setting one of them, or something in it, is a mistake that says what to do instead: `ink = 3`, `ink["###"] = 14`, `query.key = 1`, `drawing[0] = "x"`. What the page fills or sets, in the table above, is the exception. JavaScript ignores without a word a change of one character of a text, as in `drawing[0][1] = "x"`.

## Time

- **N3** `t` is the clock of a page. It is a whole number that counts 8000 a second, from 0 when the page is opened. `Date` (J3) follows it. It waits while the page is out of sight or the device asleep, after one second at most. It also waits at 0 while the sound of the page opens (C12).
- **N4** The code runs once, from top to bottom, when the page is opened. Nothing is kept from the time before, except `memory`. While a page is being edited, the code runs again at each change, and `t` goes on.
- **N5** For each picture, nfox runs in this order: `every`, `show`, `ink`, `palette`. Then the cursor moves on. `every` stands here for the functions given to `every`, and so on. Those of `show` and `ink` are called in the order of the drawing, left to right then down, and those of `""` last, in the same order. Those of `palette` are called from colour 0 to 15.
- **N6** The number of pictures per second depends on the device. A function given to `show`, `ink` or `palette` should only compute, from `t` and from what `every`, `touch` and `drag` have changed.

## Keys and values

`show`, `ink`, `touch` and `drag` all take a key, then what to do with it. `every` takes a number of ticks instead of a key.

```js
show("###", 1)          // shows 1
show("###", 2)          // the same key: shows 2 instead
show("###", null)       // forgets the key: the drawing is back
```

- **N7** What follows the key is a value, or a function that returns it. The function receives `(t, x, y)`: the time, then the column and the line of the cell where the key starts, counted from 0. When the key is in several places, it is called for each. In `palette` it receives only `t`.
- **N67** For one function and one key, only the last call counts: it replaces the one before, and does not add to it. `null` in place of the value forgets the key, as if it had never been given. This is not a function that returns `null`: that key is still there, and still keeps its cells from `""`.
- **N68** These functions can be called at any time: while the code runs, in `touch`, in `every`. What they change shows in the next picture.
- **N69** A key that is not a text, or a value that is missing, `undefined` or of the wrong kind, is a mistake, told with the line of the call.
- **N8** In `show`, `ink`, `touch` and `drag`, a key is a piece of the drawing, as it is written in the file, never as it is on screen. It is on one line, and it is found everywhere it is.
- **N9** nfox looks for the keys from left to right, and at each cell the longest one wins. The order of the code does not matter. Each function looks for its own keys: a cell can be in a key of `show` and in another of `ink`.
- **N10** The key `""` stands for every cell that no other key of the same function covers. What is given to it is called for each cell, with the place of that cell. In `ink`, cells that already have a colour are left out.
- **N11** A key that is not in the drawing does nothing. The shell says so.

### `show`: what is shown

The value takes the place of the key. It has as many cells as the key, no more. With `score: ###` in the drawing, each of these lines alone shows what is on its right:

```js
show("###", "ok")         // score: ok
show("###", "bravo")      // score: bra
show("###", 42)           // score:  42
show("###", 12345)        // score: ###
show("###", null)         // score: ###
show("###", ["ok", 12])   // score: ok
```

In the last one, `ok` is in light red: `[text, colour]` is a pair, not a list of cells. It serves mostly in a function that chooses both at once. Here, each `·` of the drawing becomes a red `♦` or a green `♣`, by its place:

```js
show("·", (t, x, y) => (x + y) % 2 ? ["♦", 12] : ["♣", 10])
```

- **N12** `show(key, value)` shows the value in place of the key. Where a function returns `null` or `undefined`, the drawing stays.
- **N13** A text is put at the left of the place. It is cut when it is too long, and filled with spaces when it is too short. `false` empties the place. Any other value is turned into a text.
- **N14** A number is put at the right of the place. When it is too wide, the drawing stays.
- **N15** A list of two, `[text, colour]`, gives what is shown and its colour, written as in `ink` (N17). `[null, 12]` keeps the drawing and gives it the colour. `["♦"]` alone gives no colour.
- **N16** A character that is not one of the 256 shows as `?`.

### `ink`: its colour

```js
ink("###", 14)               // yellow, on black
ink("###", 14 + 16 * 1)      // yellow, on blue
ink("###", t => t >> 12 & 1 ? 14 : 7)   // grey, then yellow, about every half second
```

- **N17** `ink(key, colour)` gives a colour, from 0 to 255: the ink, from 0 to 15, plus 16 times the paper. A function that returns `null` or `undefined` gives none.
- **N18** For one cell, the first of these that gives a colour wins: the colour of a pair in `show` (N15), the `ink` of a key, that of `""`, the maps of the file, then 7. An `ink` of a key that gives none goes straight to the maps.
- **N19** A colour that is not a number, or is outside 0 to 255, is a mistake, in `ink` as in a pair of `show`. Fractions are cut.

### `palette`: the sixteen colours

```js
palette[6] = [63, 33, 0]      // all that has colour 6, brown, turns orange
```

- **N20** `palette[n]`, with `n` from 0 to 15, gives `[red, green, blue]`, each from 0 to 63. Every cell of that colour changes at once. `null` and `undefined` give the VGA colour back.
- **N21** Any other key or value is a mistake. Fractions are cut.

### `touch` and `drag`: the finger

```js
touch("[ door ]", "/night")                    // opens the page "night"
touch("[ web ]", "https://example.com/")       // leads out of nfox
touch("[ +1 ]", () => { n++ })                 // changes a variable of the page
drag("░", (t, x, y) => { trail.push([x, y]) })   // from a ░, notes each cell that the finger goes over
```

- **N22** The function given to `touch(key, …)` is called when a finger, a mouse or the keyboard presses the key and lets go. It receives the cell touched. An address can be given instead of a function (N24).
- **N23** A finger is wider than a cell: when it falls beside, the closest key answers, up to 3 columns away, or 1 line and 1 column. It then receives the cell where the key starts. The key `""` answers when no other is that close. The distance is in a straight line, where one line counts as 1.6 columns, and between two keys as close, the first of the drawing wins.
- **N24** When what is given to `touch`, or what its function returns, is a text that starts with `/`, nfox opens the page at that address (P15). One that starts with `https://` leads out of nfox (P16, E20). It is written as browsers do, and one that is not a web address, is longer than Q11 allows, or has a username or a password does not open, and the person is told. Anything else that is returned is ignored, and anything else that is given is a mistake.
- **N25** The function given to `drag(key, …)` receives `(t, x, y, first)`: once when the finger lands on the key, with `first` true, then in each cell it goes over, wherever that is. No cell is skipped: between two places, the finger goes in a straight line. It is exact: N23 does not apply.
- **N26** A finger that `drag` takes does not scroll the page, and `touch` does not see it.

### `every`: steps of time

```js
every(8000, () => { seconds++ })     // once at the start, then once a second
```

- **N27** The function given to `every(n, …)` is called each time `t` passes a multiple of `n`, and receives that multiple as `t`. It is called a first time with the last multiple passed, before the next picture. Fractions of `n` are cut, and a step under 64 counts as 64. Another function with the same `n` takes its place and keeps its rhythm. `every(n, null)` stops it, from the function itself too, and it starts afresh if it is given again. Two things that go at the same rhythm go in the same function.
- **N28** No step is lost. When the device is late, the missed steps of all of them come one after the other, in the order of time, and at the same time from the smallest `n`. They may take several pictures. So the number of pictures changes nothing.

## Sound

```js
audio = t => t * 440 / 8000 % 1 * 64 + 96    // a note of 440 Hz: 440 times a second, from 96 to 159
```

- **N29** `audio` is a function that the page defines. It receives `t` and gives one byte, 8000 times a second. Only the lowest 8 bits count, fractions are cut, and 128 is the middle.
- **N30** It has to be defined when the code has run. One given later is not heard.
- **N31** Sound is computed ahead of the picture, by blocks. `audio` should depend only on `t` and on what `every`, `touch` and `drag` have changed.

## Buttons

```js
every(256, () => { if (button.right) x++ })
```

- **N32** `button.up`, `down`, `left`, `right`, `a` and `b` are `true` while they are held. Setting one is a mistake (N2).
- **N33** They change only when `t` passes a multiple of 256, and a press lasts at least that long. Read in `every(256, …)`, none is missed.
- **N34** A page does not know which key or which drawing a button is. The shell offers the buttons that the page has read.

## Cursor

`show` changes the drawing in place. `cursor` writes on a screen behind it, character after character, as an old terminal did:

```js
cursor.at(10, 4).ink(14).type("hello").wait(8000).clear()
```

It goes to column 10 of line 4, writes `hello` in yellow, waits for a second, then wipes the screen.

- **N35** Calls to `cursor` queue up and run one after the other. All of them can be chained.

| Call | Effect |
| --- | --- |
| `at(x, y)` | goes to a cell, `x` from 0 to 199, `y` from 0 to 999 |
| `ink(c)`, `ink(c, paper)` | colour of what comes next: `c` as in N17, `paper` from 0 to 15 |
| `blink()`, `blink(false)` | what comes next blinks (C9), or not |
| `type(text)` | writes; `\n` goes to the start of the next line and costs two characters, other control characters are spaces |
| `clear()`, `erase()` | wipes the screen and goes to its start; wipes the line from the cursor to its end |
| `wait(ticks)` | waits, in ticks of `t` |
| `pad(n)` | waits as long as `n` characters take |
| `screen(columns, lines)` | makes the page at least that large, 200 by 1000 at most |

- **N36** `cursor.speed` is in bauds, 14400 at first: ten bits per character. A character costs one, any other call costs six, except `wait` and `pad`, which cost what they say, and `screen`, which is not queued. A new speed counts for all that is not written yet.
- **N37** `cursor.idle` is `true` when nothing is left to do.
- **N38** `screen` works only while the code runs for the first time. The cells it adds are blank, and `""` covers them too. `drawing` does not change.
- **N39** What the cursor writes shows where the page leaves a space on black. A colour given there by a pair of `show` hides it, and one given by `ink` replaces its colour.
- **N40** The cursor starts at the first cell, with ink 7 on paper 0. It goes to the next line as soon as one is full, and the screen then scrolls by one line if it was the last. What is wiped, and the line that comes, are spaces with ink 7 on paper 0. A cell outside the screen is brought back to its edge. A value out of the range of the table above is a mistake.

## Another page

A page that changes another one is a tool. It never reaches a page by itself: it asks, and the person chooses.

```js
touch("[ open ]", () => file.open())
file.onOpen = () => { source = file.text }
touch("[ save ]", () => file.save(source))
```

- **N41** `file.open()` asks for a page, and `file.save(text)` asks to keep one, whole. The person answers. Only the last demand of a picture counts, and only within a second after a touch, a drag, a button or the Enter of a field (N47).
- **N42** `file.onOpen` is a function, called without arguments each time a page was chosen.
- **N43** `file.name` and `file.text` are the page that was given, written as in F26 to F28 of `format.md`, or `null` before. After a save, they are what was saved. A refusal is not told. When the code runs again, the next time included, they are there from its first line: the last page of the device that was given or saved, as it is now, or `null` when it is no longer there under this name. `file.onOpen` is not called for it.

## Typing

What the person types goes in an object of the page, its field. The page shows it where it wants. With `> ________` in the drawing:

```js
const line = { text: "", onEnter() { answer(line.text); line.text = "" } }

touch("________", () => keyboard.open(line))
show("________", () => line.text)
```

- **N44** `keyboard.open(field)` brings the keyboard. `field` is an object of the page, which nfox fills with what is typed. Anything but an object is a mistake.
- **N45** `keyboard.open` works only in a function of `touch`, or in the `onEnter` of a field. Elsewhere it is a mistake: a phone shows its keyboard at no other moment.
- **N46** nfox never shows a field. The page does, with `show` and `ink`, caret included.

| In a field | Meaning |
| --- | --- |
| `text` | what is typed so far; nothing at first is the empty text |
| `caret` | where the next character goes, counted from 0; at first the end, unless the page says where |
| `anchor` | the other end of what is selected; equal to `caret` when nothing is |
| `lines` | `true` for a text of several lines |
| `onEnter` | a function that receives `t` |

- **N47** In a field of one line, Enter calls `onEnter`, and the keyboard stays. An address that it returns opens, as in `touch` (N24). In a field with `lines`, Enter goes to the next line, and `onEnter` is not called.
- **N48** The page can change a field at any time, and nfox follows. A new `text` puts the caret at its end, and a new `caret` selects nothing, unless the page changes `caret` or `anchor` too.
- **N49** `keyboard.field` is the field in use, or `null`. It cannot be set. A field that is not in use keeps what it has.
- **N50** `keyboard.close()` puts the keyboard away. So do Escape, Tab, the key of a phone that hides it, a touch where nothing answers, and leaving the page. The page is not called: it reads `keyboard.field`.
- **N51** What is typed or pasted has only the characters of nfox. Another becomes the nearest one, or `?` (C5). A tab becomes four spaces and, in a field of one line, the end of a line becomes a space. What the page itself put in `text` stays.
- **N52** A field holds 100,000 characters. What is typed beyond is left out.
- **N53** While a field is in use, keys write, and `button` stays `false`.
- **N54** A page cannot know how much of it the keyboard of a phone hides. nfox keeps the line touched in sight.

## What is kept, and what a link says

```js
memory.best = Math.max(memory.best ?? 0, score)   // still there the next time
touch("[ door ]", "/tower?key=7")                // opens "tower", and tells it something
if (query.key === "7") open = true                // in "tower", reads it
```

- **N55** `memory` is an object that the page fills as it likes. It is there, as it was left, when the code runs the next time. It is empty the first time.
- **N56** It is kept as JSON: objects, lists, texts, numbers, `true`, `false` and `null`. Anything else is lost or changed as `JSON.stringify` does.
- **N57** nfox saves it a few times a second, and when the page closes. `memory = {…}` replaces it whole.
- **N58** When it is larger than Q9 allows, or when it is not an object, it is not saved. The person is told, the page goes on, and what was saved before stays.
- **N59** The memory goes with the name of the page on this device, and follows it when it is renamed. That of a page played from a share link goes with its text, and that of a file outside the folder of pages with its place.
- **N60** Two pages open at once with the same name do not see each other: the last one to save wins.
- **N61** In `touch`, `"/tower?key=7&from=cellar"` opens the page `tower`, where `query.key` is `"7"` and `query.from` is `"cellar"`. It is written as in a web address: `encodeURIComponent` writes any text, and `+` is a space. The name before the `?` is written as it is.
- **N62** `query` always gives texts, or `undefined` for a name that the link does not have. When a name comes twice, the last one counts. It cannot be changed.
- **N63** A link that says more than Q10 allows does not open, and the person is told.

## The drawing and the characters

With the page of "The idea":

```js
drawing[0][1]                    // "s"
drawing[0].indexOf("[ +1 ]")     // 14
```

- **N64** `drawing[y][x]` is the character at line `y`, column `x` of the drawing, both counted from 0. It is the drawing of the file, whatever `show` changes, with its lines filled with spaces up to the width of the page. `drawing` cannot be changed (N2), and nothing gives a page what is on screen.
- **N65** `chars[n]` is the character `n` of code page 437. It is a text of 256 characters.

## JavaScript

nfox has one engine, QuickJS, version 2025-09-13, the same bytes on the site and in the terminal. So a calculation gives the same result everywhere, `Math.sin` included.

- **J1** The language is ECMAScript 2023, as a script. `import`, `export` and `await` outside a function are mistakes.
- **J2** The rule for what is there: **the language is there, what reaches outside is not.**
- **J3** `Date` is that of the device, with its time zone. It goes with `t`: it is the date when the page was opened, plus the time counted by `t`. So it does not move while a function runs, and in `every` it is the date of that step. After the device slept, or when its clock was set, nfox puts it right.
- **J4** `Math.random` starts from a seed that nfox draws when the page is opened. What it gives depends only on the seed, on `t`, on what is running (N5, a step of `every`, a touch, a drag, the Enter of a field, an answer to a search, a byte of sound) and on how many numbers were drawn there. The number of pictures per second changes nothing.
- **J5** While a page is edited, the seed stays, and the code finds the same numbers each time it runs again. "Start again" draws another seed.
- **J6** The numbers of J4 are not promised to stay the same in later versions of nfox. A work that must play the same for ever brings its own generator.
- **J7** These standard names are there, and no other:

| Group | Names |
| --- | --- |
| Values | `undefined` `NaN` `Infinity` `globalThis` |
| Basic types | `Object` `Function` `Boolean` `Number` `BigInt` `String` `Symbol` |
| Collections | `Array` `Map` `Set` `WeakMap` `WeakSet` `WeakRef` `FinalizationRegistry` `Iterator` |
| Bytes | `ArrayBuffer` `SharedArrayBuffer` `DataView` `Int8Array` `Uint8Array` `Uint8ClampedArray` `Int16Array` `Uint16Array` `Int32Array` `Uint32Array` `BigInt64Array` `BigUint64Array` `Float16Array` `Float32Array` `Float64Array` |
| Tools | `Math` `JSON` `RegExp` `Reflect` `Proxy` `Promise` `Date` |
| Functions | `parseInt` `parseFloat` `isNaN` `isFinite` `encodeURI` `encodeURIComponent` `decodeURI` `decodeURIComponent` `escape` `unescape` `eval` |
| Errors | `Error` `EvalError` `RangeError` `ReferenceError` `SyntaxError` `TypeError` `URIError` `AggregateError` `InternalError` (of QuickJS, not standard) |

- **J8** Absent, though standard: `Intl`, `Atomics`. Methods such as `toLocaleString` exist, and ignore the language of the person.
- **J9** Absent, because they belong to browsers or to Node and not to the language: `document`, `window`, `fetch`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `queueMicrotask`, `performance`, `crypto`, `console`, `localStorage`, `structuredClone`, `TextEncoder`, `atob`, `WebAssembly`, `require`, `process`.
- **J10** `Promise`, `async` and `await` work. What waits goes on before the next step, picture or touch. There are no timers: a page waits for what it does itself, in `every` or in `touch`.
- **J11** A mistake after an `await` stops the page, with its line, when it is in a function given to `touch`, `drag`, `every`, `file.onOpen` or the `onEnter` of a field. Elsewhere it is not told. `keyboard.open` (N45) does not work after an `await`, and what an `async` function gives opens no page.
- **J12** `import()` always fails.
- **J13** The engine also has some methods newer than ECMAScript 2023, such as `Object.groupBy` or `Set.prototype.union`. They work, but only ECMAScript 2023 is promised.

## Limits and mistakes

- **J14** A page has 32 MiB of memory and 256 KiB of stack.
- **J15** It has a limited time: half a second to run its code, plus 1 ms per 1000 characters, then 200 ms for each picture, each block of sound, each touch and each Enter of a field. After that it is stopped. A slow device reaches the limit sooner.
- **J16** A mistake while the code runs for the first time means that the page does not open: its drawing is shown alone, or its last good version while it is being edited. A mistake later stops the page, with its last picture. The shell tells the mistake and its line in the file.
- **J17** Only characters, colours, bytes of sound, a page to open with its `query`, demands of `file`, criteria and addresses of `pages`, the field of `keyboard` and `memory` leave a page. The last two go no further than the device, and those of `pages` no further than the server (R12).
