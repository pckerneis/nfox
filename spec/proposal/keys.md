# Proposal: a page chooses the keys of its buttons

**Draft, not coded.** [`README.md`](README.md) says how proposals work. This one would complete the part "Buttons" of [`api.md`](../api.md) and rules E9 and E10 of [`shell.md`](../shell.md).

## The idea

`button` stays as it is: six buttons, the only way for a page to read the keyboard outside of a field. `keys` says which keys hold each of them, as `palette` says which colour each of the sixteen numbers looks like.

```js
keys.a = "KeyF"                  // F, and no longer X nor space
keys.up = ["ArrowUp", "KeyW"]    // either of the two

every(256, () => { if (button.a) jump() })
```

The code of the page reads `button.a`, whatever the key. A page that says nothing about `keys` plays as it does without this proposal.

## Rules

- `keys.up`, `down`, `left`, `right`, `a` and `b` can be filled by the page, each with the name of a key or a list of names. Another button, another name or an empty list is a mistake, with its line.
- What is given replaces the keys that the button had at first (E10). To keep them, the page lists them too: `keys.a = ["KeyF", "KeyX", "Space"]`.
- `null` and `undefined` give the first keys back, as in `palette` (N20).
- Each button is on its own: giving a key to one does not take it from another. A key of two buttons holds both.
- A key is named by its place, with the name that it has on an American keyboard: `KeyA` to `KeyZ`, `Digit0` to `Digit9`, `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight` and `Space`. So `KeyW` is the key marked Z on a French keyboard.
- `KeyM` is not among them, since M opens the menu (E12). Escape, Tab, Enter, Page Up and Page Down stay with the shell too.
- `keys` can change at any time. A button whose keys change is let go, until one of its new keys is pressed.
- `keys` changes nothing on a touch screen: the pad shows the same buttons, with the same names.
- The last line (E9) shows the keys that the page chose, for the buttons that it has read.
- N32, N33 and N53 stay as they are: `button` is read only, changes every 256 steps of `t`, and stays `false` while a field is in use.

## Limits

- **Terminals.** Some only say which letter was typed, not where its key is. There, nfox takes the letter for the place on an American keyboard, except for the first keys of B, which it finds on other layouts too. On a French keyboard, `KeyW` is then the key marked W. Terminals that do not report the release of a key do not follow several keys held together well either (T8, T10).
- **Six actions.** It is little for two people on one keyboard. A piano can use `touch` on its drawing, which works everywhere.

## Left out on purpose

- **Reading any key**, as in `key.KeyF`. On a touch screen, the shell could not tell what F is for, nor where to draw it. It could only offer the keys agreed in advance, which is what `button` is.
- **Buttons with names of their own**, as in `keys.jump = "KeyF"`. They would need a place on the pad. They can be added later, if a page needs them.

## To settle

- **The name.** In [`platform.md`](../platform.md), a key is a piece of the drawing, as in `show("###", 42)`. `keys` could be confused with it. `button.keys.a = "KeyF"` is another way to write it, that keeps it next to what it changes.
