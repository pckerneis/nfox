---
title: plasma
model:
  ascii: false
---
# plasma

Everything at once: a `@canvas` whose every cell is a function of `x`, `y` and
`frame`, coloured by `sin` maths and cycling on the tick clock — plus a button
that rewrites the field through a ternary.

@canvas 64x22
char: ascii ? charAt(" .:-=+*#@", floor((sin(x/7 + frame/18) + sin(y/5 + frame/22) + sin((x + y)/9 + frame/13)) * 2 + frame/12) % 9) : " "
bg: ascii ? null : floor((sin(x/7 + frame/18) + sin(y/5 + frame/22) + sin((x + y)/9 + frame/13)) * 2 + frame/12) % 8 + 8
@end

mode: {ascii ? "ascii" : "colour"}   ·   frame {frame}   [action:toggle|switch mode]

@on tick
@end

@on action:toggle
ascii = !ascii
@end

---

The canvas has no loop of its own — the renderer walks the grid and evaluates
the `char` and `bg` expressions once per cell. `bg` returns a number, which
indexes the colour ramp, so `floor(sin(...) + frame/12)` cycles hues. In ascii
mode the ternary flips `bg` to `null` (no fill) and `char` to a `charAt` ramp —
same field, drawn as glyphs. No random(): a frame is fully determined by
(state, frame), so it is reproducible.