---
title: widget reference
model:
  rows: 2
  presses: 0
  name: you
---
# widget reference

Every markup element the platform understands, one section per element, with
a live example. Open [source] to see the exact syntax behind anything here.

## headings

This page's title is `# widget reference`; each section below is `## …` —
Up to 6 levels are supported.

## paragraphs

Plain text wraps to the reading column on its own. A blank line ends a
paragraph and starts the next block — there is no other way to break one.

## lists

- a list item starts with `- ` (or `* `)
- as many as you like
- a long item wraps with a hanging indent, same as this rather wordy one does
  once it runs past the edge of the reading column and needs a second row

## quotes

> a quoted line starts with `> `
> several in a row stack into one quote block

## rule

A `---` on its own line draws a horizontal rule:

---

## code

A fenced block (\`\`\`) keeps its formatting exactly, ascii art and all:

```
 /\_/\
( o.o )
 > ^ <
```

## inline code

Wrap text in `backticks` to keep it literal — a tag like `[fg:red]` or an
expression like `{2+2}` stays unprocessed inside them.

## colour

[fg:green]foreground[/fg] and [bg:blue]background[/bg] are independent tags;
combine them for [fg:bright-yellow][bg:magenta] both at once [/bg][/fg].

## links

[Relative links](/) navigates inside the platform; an external address like
[example.com](https://example.com) opens elsewhere.

## input

Name: [input:name] — a text field bound to `state.name`, live: {name}.

## actions

[action:demo|press me] fires a handler. Presses: {presses}

@on action:demo
presses += 1
@end

## expressions

`{expr}` evaluates arithmetic and logic against state: `{2 + 2}` is {2 + 2},
and a ternary like `{presses > 0 ? "yes" : "no"}` reads
{presses > 0 ? "yes" : "no"}.

## conditionals

`@if`/`@else`/`@end` pick a branch by condition:

@if presses > 0
you've pressed the button {presses} time{presses == 1 ? "" : "s"}.
@else
you haven't pressed the button yet — try it above.
@end

## tables

A table is just text. Type pipes and dashes; the grid is drawn with
box-drawing characters and the columns size themselves.

| Name        | Type | Default | Description           |
| ----------- | ---- | :-----: | --------------------- |
| show_header | bool |  True   | Show the table header |
| fixed_rows  | int  |    0    | Number of fixed rows  |

Cells can hold `{expressions}` too — they recompute live:

| Metric       | Value       |
| ------------ | ----------: |
| rows visible | {rows}      |
| doubled      | {rows * 2}  |

[action:more|add a row]  [action:fewer|remove a row]

@on action:more
rows += 1
@end

@on action:fewer
rows -= 1
@end

> alignment: `:--` left, `:-:` center, `--:` right.

## canvas

A `@canvas WxH` block is a fixed grid whose `char`/`fg`/`bg` are expressions,
evaluated once per cell with `x`, `y` (and `frame`/`time`, if the document
has a clock) in scope:

@canvas 20x4
char: (x + y) % 4 == 0 ? "#" : "."
fg: floor(x / 4 + frame / 10)
@end

## the clock

An empty `@on tick` opts the whole document into the frame loop — this page
has one, which is why the canvas above is drifting: frame {frame},
{time}ms elapsed. `@on open` (fires once per visit) and `@on key:<Key>`
(fires on a keypress) work the same way, just on a different event.

@on tick
@end