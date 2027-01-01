# The file of a page

This file says how the text of a page is read and written. [`api.md`](api.md) says what its code can do. [`platform.md`](platform.md) says how to use these files.

## Example

```js
/* nfox 1
author: fox
description: a door to the night.
  Touch it, and it opens.
*/
/* drawing
 ▄▄  fox
 ██  [ go ]
*/
touch("[ go ]", "/night")

/* ink
 66  eee
 cc
*/
/* paper
     111
*/
```

The first comment says what the page is. The next one is its drawing: a square, brown above and light red below, the word `fox` in yellow on blue, and `[ go ]`, which opens the page `night` when it is touched. A map has one digit per cell, at the same place as in the drawing: in `ink`, the `e`s are under `fox`, and `e` is colour 14, yellow. A blank leaves grey on black.

## The text

- **F1** A page is one text, in UTF-8. A byte order mark at the start and carriage returns are ignored.
- **F2** The text holds the header, the drawing, the code and the colour maps, and nothing else. The name of the page is not in it: it is that of the file (F29), or is given beside the text (F30).
- **F3** The text is a valid JavaScript script: the header, the drawing and the maps are comments. The whole of it is given to the engine, so an error carries the line of the file.
- **F4** Any text at all is a page. One that does not start as in F5 is all drawing, without header, code or maps.

## The header

- **F5** The first line that is not blank starts with `/* nfox 1`, in lower case. More or fewer spaces around `/*`, `nfox` and `1` do not matter. Nothing else is on that line, except a `*/` and what follows it.
- **F6** The number is the version of the rules of a page, those of this file and of `api.md`. It grows when a change of the rules would make a page play in another way. A name added to the rules does not change it.
- **F7** Without a number, the version is 1. nfox always writes the number.
- **F8** A version that nfox does not know is a mistake, told with its line, and the page does not run.
- **F32** The header goes up to the first `*/`. Each of its lines is a field, `name: value`, that starts with its name. A name is made of letters, digits, `-` and `_`, starts with a letter, and its capitals do not matter. A value can run over several lines: those after the first start with a space or a tab. Its line ends are kept, and so are blank lines between two of its lines, but not the spaces around each line. Other blank lines are ignored. When a name comes twice, the last one counts.
- **F33** Any other line in the header is a mistake, told with its line, and the page does not run.
- **F34** These fields have a meaning. All are optional. Any other name is allowed: nfox keeps it, and does nothing with it.

| Field | |
| --- | --- |
| `author` | who made the page, as they want to be called |
| `description` | what the page is, on one line or more |

- **F35** The header changes nothing in the way a page plays, and the code cannot read it. nfox never fills it nor changes what it says, in a remix either. Only the command that makes a page out of a drawing (T18) fills the header of that new page.
- **F36** What the header says is not checked. Who published a page is told by its address (P1), never by `author`. The name of a page (F2) and its tags (P11) are not in the header: a field `name`, `title` or `tags` has no effect.

## The drawing

- **F9** The drawing starts with a line that is exactly `/* drawing`, with nothing before or after, and stops at the next `*/`. Text before `*/` on its line is the last line of the drawing, and text after it is code.
- **F37** The drawing is anywhere after the header: before the code, after it, or between two statements. Its place changes nothing in the way a page plays.
- **F38** A page without a drawing has an empty one. A second drawing is a mistake, told with its line.
- **F10** The drawing is taken as it is: no escapes, and a backslash is a backslash.
- **F11** `*/` in the drawing is written `*∕`, with U+2215 in place of `/`. nfox turns it back when it reads the file, so the page and its code only know `*/`.
- **F12** A `*/` typed by hand inside the drawing is a mistake, told with its line, when a line that is only `*/` comes further down before any other comment. So is a drawing that no `*/` closes, told with the line where it starts.
- **F13** One character is one cell. Characters are the 256 of C2 in [`screen.md`](screen.md).
- **F14** Any other character, a tab included, still takes one cell, and shows as `?`. The shell names them.
- **F15** A page is as wide as the longest line of its drawing or maps, and 40 columns at least. It is as high as its drawing, and one line at least. Short lines are filled with spaces.
- **F16** A drawing has at most 200 columns and 1000 lines. A larger one is refused.

## The code

- **F17** The code is all that follows the header, except the drawing and the maps. It may be empty.
- **F18** The code is a classic script, not a module. It is in strict mode only when its first statement is `"use strict"`.

## The colour maps

- **F19** A map starts with a line that is exactly `/* ink` or `/* paper`, with nothing before or after, and stops at the next `*/`. `ink` is the colour of the character, `paper` the colour behind it.
- **F20** The first line of a map is the first line of the drawing, and each character is one cell. Digits go from `0` to `f`, in either case.
- **F21** A space, or a line that stops early, leaves the default: ink 7, paper 0, which is grey on black.
- **F22** Any other character in a map is a mistake, told with its line, and the page does not run.
- **F23** Both maps are optional. nfox writes them after the code, and reads them anywhere after the header. When one comes twice, the last digit given to a cell wins.
- **F24** Lines of a map below the drawing are ignored.
- **F25** The drawing and the maps are found by their first line alone, even inside a string of the code. nfox adds a space after `/* drawing`, `/* ink` or `/* paper` when it writes code that has such a line, so that it stays code.

## What nfox writes

- **F26** nfox writes the header, then the code with the drawing where it was in it, then the maps. The header is `/* nfox 1 */` when it says nothing. Otherwise its lines stay as they were written, without the spaces at their end, between `/* nfox 1` and `*/`. An empty drawing that was not in the text comes right after the header. The `*/` that closes a comment is alone on its line, except in `/* nfox 1 */`. Lines end with `\n`. Once the drawing is painted, `ink` comes before `paper`, and an empty map is left out; until then, maps stay as they were written.
- **F27** Reading what nfox wrote, then writing it again, gives the same text.
- **F28** A page is always saved this way, however it was written by hand. A tool always receives a page written this way.

## Around the text

- **F29** In a folder, a page is a file `.js`, named after the page. Characters that some systems refuse in a file name are written `%` and the two hexadecimal digits of their code: `< > : " | ? * \ / %`, codes 0 to 31, a dot at the start, a dot or a space at the end.
- **F30** A share link is the address of nfox, then `#~1`, then a page. It holds the name of the page, a line end and its text, in UTF-8, compressed as zlib (RFC 1950), in base64url without `=`. The text takes at most 4 MiB once unpacked.
- **F31** A link with a password starts with `#~2`: 16 bytes of salt, 12 bytes of nonce, then the same compressed bytes sealed with AES-256-GCM, all in base64url. The key comes from the password, in NFC, by PBKDF2 with SHA-256 and 600,000 turns.

## For ever

- **F39** A page of version 1 opens for ever, and plays as the rules of version 1 say. The same goes for each version after it. When the number grows (F6), nfox keeps the rules of the versions before, and plays each page with those of its own. Saving a page does not change its version. What the rules do not promise, as in J6 and J13, can still change.
- **F40** A share link opens for ever. nfox reads all the kinds of links that it has ever made, whatever the address before the `#`. A new kind takes another number after `#~`, and no number is used again. If the site moves, its former address leads to the new one, with what follows the `#`.
