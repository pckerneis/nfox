# nfox

A place to write, play and share pages made of characters. A page is a drawing in the 256 characters of code page 437, and JavaScript that brings it to life, with 16 colours at a time and sound at 8 kHz. It plays the same on the site and in a terminal.

```js
/* nfox 1
 score: ###   [ +1 ]
*/
let n = 41

show("###", () => n)
ink("###", 14)
touch("[ +1 ]", () => { n++ })
```

## Where to start

The rules come first, and the code follows them. [`spec/platform.md`](spec/platform.md) says what nfox is, how to use the rules, and in which order it is built. [`spec/api.md`](spec/api.md) is the one to read to write a page.

The engine that plays a page is in `src/engine/`. It knows nothing of the browser nor of the terminal, which come next.

## Working on it

Plain JavaScript, with no build step. Types are written in comments, and TypeScript only checks them. It needs Node 24 or later. Biome checks the style of the code and formats it.

```
npm test         # the tests, with nothing to install
npm install      # once, for what follows
npm run types    # checks the types
npm run lint     # looks for mistakes, and checks the format
npm run format   # puts the code in that format
npm run check    # tests, types and lint, as on each pull request
```

## Licences

- The code is under the [GNU Affero General Public License, version 3](LICENSE) (`AGPL-3.0-only`).
- The files of `spec/` are under [Creative Commons Attribution 4.0](spec/LICENSE) (`CC-BY-4.0`), except the font, `spec/font.hex`, which is in the public domain (CC0 1.0).
- The pages that people publish are under CC BY 4.0 too (rule P8).
- QuickJS, in `vendor/quickjs/`, is under the [MIT licence](vendor/quickjs/LICENSE).
