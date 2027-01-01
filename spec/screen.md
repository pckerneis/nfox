# What comes out of a page

This file says how the characters, the colours and the sound of a page are shown and played, to the pixel and to the byte. [`platform.md`](platform.md) says how to use these files.

## Characters

- **C1** A cell is 8 pixels wide and 16 high. Pixels are square, and cells touch: there is no space between two of them.
- **C2** A page has 256 characters, those of code page 437. Codes 1 to 31 and 127 are drawings, not controls. The code of a character is the number of its line plus that of its column:

```
      0 1 2 3 4 5 6 7 8 9 a b c d e f
00      ☺ ☻ ♥ ♦ ♣ ♠ • ◘ ○ ◙ ♂ ♀ ♪ ♫ ☼
10    ► ◄ ↕ ‼ ¶ § ▬ ↨ ↑ ↓ → ← ∟ ↔ ▲ ▼
20      ! " # $ % & ' ( ) * + , - . /
30    0 1 2 3 4 5 6 7 8 9 : ; < = > ?
40    @ A B C D E F G H I J K L M N O
50    P Q R S T U V W X Y Z [ \ ] ^ _
60    ` a b c d e f g h i j k l m n o
70    p q r s t u v w x y z { | } ~ ⌂
80    Ç ü é â ä à å ç ê ë è ï î ì Ä Å
90    É æ Æ ô ö ò û ù ÿ Ö Ü ¢ £ ¥ ₧ ƒ
a0    á í ó ú ñ Ñ ª º ¿ ⌐ ¬ ½ ¼ ¡ « »
b0    ░ ▒ ▓ │ ┤ ╡ ╢ ╖ ╕ ╣ ║ ╗ ╝ ╜ ╛ ┐
c0    └ ┴ ┬ ├ ─ ┼ ╞ ╟ ╚ ╔ ╩ ╦ ╠ ═ ╬ ╧
d0    ╨ ╤ ╥ ╙ ╘ ╒ ╓ ╫ ╪ ┘ ┌ █ ▄ ▌ ▐ ▀
e0    α ß Γ π Σ σ µ τ Φ Θ Ω δ ∞ φ ε ∩
f0    ≡ ± ≥ ≤ ⌠ ⌡ ÷ ≈ ° ∙ · √ ⁿ ² ■
```

- **C3** Codes 0, 32 and 255 are all the space, U+0020. A character that is not in the table is shown as `?`. Some look like others: `µ` is U+00B5, `ß` U+00DF, `Ω` U+03A9, `∙` (code f9) U+2219, `·` (code fa) U+00B7, `•` (code 07) U+2022, `■` U+25A0.
- **C4** The font is Modern DOS 8x16, version 20190101.02, by Jayvee Enaguas, in the public domain (CC0 1.0), with one change: `▄` is cut to the lower half of its cell. [`font.hex`](font.hex) has it whole: one line per character, with its code, then 16 bytes from the top row to the bottom one, the left pixel in the highest bit.
- **C5** What is typed, pasted or imported has only these characters. The text is put in NFC, and controls, invisible characters and lone accents are left out. Then, for each character that is not in the table, the first of these that works:

| Character | Becomes |
| --- | --- |
| `“` `”` `„` | `"` |
| `‘` `’` | `'` |
| `‚` | `,` |
| `‐` `‑` `‒` `–` `―` `−` | `-` |
| `—` | `--` when it is typed, `-` elsewhere, so that a drawing stays aligned |
| `×` `œ` `Œ` | `x` `oe` `OE` |
| `μ` (U+03BC) `β` | `µ` `ß` |
| `●` `▪` `▶` `◀` | `•` `■` `►` `◄` |
| `╭` `╮` `╰` `╯` | `┌` `┐` `└` `┘` |
| `━` `┃` `┏` `┓` `┗` `┛` `┣` `┫` `┳` `┻` `╋` | `─` `│` `┌` `┐` `└` `┘` `├` `┤` `┬` `┴` `┼` |
| any other | its form in NFKD without accents, when all of it is in the table: `À` gives `A`, `…` gives `...` |
| the rest | `?` |

## Colours

- **C6** A cell has an ink and a paper, both from 0 to 15. A pixel that is set in the font has the ink, the others have the paper.
- **C7** The sixteen colours, when `palette` says nothing, are those of the VGA. Red, green and blue go from 0 to 63:

| Number | Colour | Red, green, blue |
| --- | --- | --- |
| 0 | black | 0, 0, 0 |
| 1 | blue | 0, 0, 42 |
| 2 | green | 0, 42, 0 |
| 3 | cyan | 0, 42, 42 |
| 4 | red | 42, 0, 0 |
| 5 | magenta | 42, 0, 42 |
| 6 | brown | 42, 21, 0 |
| 7 | light grey | 42, 42, 42 |
| 8 | dark grey | 21, 21, 21 |
| 9 | light blue | 21, 21, 63 |
| 10 | light green | 21, 63, 21 |
| 11 | light cyan | 21, 63, 63 |
| 12 | light red | 63, 21, 21 |
| 13 | light magenta | 63, 21, 63 |
| 14 | yellow | 63, 63, 21 |
| 15 | white | 63, 63, 63 |

- **C8** On a screen of 8 bits per part, a value `v` from 0 to 63 is shown as `v * 4 + floor(v / 16)`: 0 gives 0, and 63 gives 255.
- **C9** A cell that blinks (`cursor.blink`) shows its character while `t & 2048` is 0, and only its paper otherwise. It changes about four times per second.

## Sound

- **C10** Each byte of `audio` lasts 1/8000 of a second, and is held until the next one, without smoothing. A byte `b` is the level `(b - 128) / 128`.
- **C11** What is under 20 Hz is taken out by a filter, so that a constant byte is silence.
- **C12** The sound of a page is heard from its first byte. The device can need some time to open its sound: a page that has `audio` then shows its first picture, and `t` waits at 0, for 10 seconds at most. When it takes more than half a second, the last line says so. After that, the page goes on without the sound that is lost. Browsers allow no sound before the first touch, key or button: a page with `audio` that opens before that, from a link for example, starts only after it (E23).
- **C13** On an iPhone, a page that has `audio` is heard even in silent mode, like a video: in a browser, from iOS 17 on. Music that another app plays can then stop. A page without `audio`, or whose sound is off, leaves that music alone.
