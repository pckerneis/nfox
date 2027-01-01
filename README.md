# nfox

A place to write, play and share pages made of characters. A page is a drawing in the 256 characters of code page 437, and JavaScript that brings it to life, with 16 colours at a time and sound at 8 kHz. It plays the same on the site and in a terminal.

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

## Where to start

The rules come first, and the code follows them. [`spec/platform.md`](spec/platform.md) says what nfox is, how to use the rules, and in which order it is built. [`spec/api.md`](spec/api.md) is the one to read to write a page.

## In a browser

```
npm start        # shows the site at http://localhost:8000/
```

This is `nfox serve`, described below, on the examples: one that is open plays again as soon as its file is saved. Reload the page after a change of the code.

The site is made of the files of this repository as they are. Once GitHub Pages is on for the repository, with GitHub Actions as its source, each change of `main` is put online. Pages are kept in the browser, and nfox opens without a network.

## In a terminal

```
npm link         # once, here: it adds the command nfox
nfox             # opens nfox on the folder you are in
nfox --help      # the other commands
```

It can also be started without installing it, on one of your pages or on one that is on the web:

```
npx github:pckerneis/nfox
npx github:pckerneis/nfox https://github.com/someone/pages/blob/main/night.js
```

Your pages are the files `.js` of the folder you are in. Write them in any editor: a page that is open plays again as soon as its file is saved. In kitty and Ghostty, nfox has its own font, to the pixel, and knows when a key is let go. For sound, it needs a program that plays it: `paplay`, `aplay`, or those of sox or ffmpeg.

Every command works on the folder you are in. For another one, name it:

```
nfox --folder ~/nfox             # opens nfox on the folder "nfox" of your home
nfox night --folder pages        # plays the page "night" of the folder "pages"
```

nfox also keeps there what pages remember, in `.memory`, and, once the folder has a page, two files for editors, `nfox.d.ts` and `jsconfig.json`.

## A page from a drawing

```
nfox import night.xb
```

This makes a page of an XBIN file, drawn in an editor such as Moebius or PabloDraw, with its author and its title when the file has them, and writes where it is. Add code to it, and it comes to life.

## A video of a page

```
nfox video night                                  # its first 30 seconds, for a phone held upright
nfox video --from 1:04 --to 2:08 night            # another moment
nfox video --size 1080x1350 night                 # another size, in pixels
```

This writes `night.mp4` in the folder you are in, with the sound of the page, ready for social networks. The page plays alone, as if nobody touched it. It needs the program [ffmpeg](https://ffmpeg.org/download.html): on a Mac, `brew install ffmpeg`.

## A GIF of a page

```
nfox gif night                                    # its first 10 seconds
nfox gif --from 1:04 --to 1:12 night              # another moment
```

This writes `night.gif` in the folder you are in, at the size of the page, pixel for pixel, with its exact colours and no sound. It needs no other program.

## A site of your own

```
nfox site site --folder pages
```

This makes, in the folder `site`, a site of the pages of the folder `pages`. It opens on the page named `home`, and needs nothing but a host of files, such as GitHub Pages. To see it while you write it:

```
nfox serve --folder pages
```

It is then at http://localhost:8001/, and a page that is open there plays again as soon as its file is saved. Nothing is written in your folders. Without a page named `home`, nfox opens on its list, with your pages in it. `--port` chooses another port.

From the folder `pages`, this is `nfox serve`, and `nfox site ..` to make the site around it. With `nfox site . --folder pages`, which does the same from above, the pages are used where they are: run the command again only after a page is added, renamed or removed, a setting changes, or nfox itself does.

Settings are kept in a file `site.json`, in the folder of the pages:

```json
{ "title": "My site", "fontSize": 24, "minColumns": 48 }
```

All are optional. `fontSize` is the height of characters, 16 when it is not there. Any whole number from 16 to 64 will do, but the font is only enlarged by whole numbers of pixels of the screen: 24 gives 32 on a screen of ordinary density, and 24 on one twice as dense. Phones keep the usual size when larger characters would leave less than 60 columns.

`minColumns`, from 20 to 200, chooses for narrow screens instead: characters are `fontSize` high where that leaves so many columns, and smaller elsewhere. The font is enlarged by a whole number there too, as it is then the sharpest, unless characters would be more than a fifth smaller than they could be: they then fill the width with exactly `minColumns` columns, with slightly softer edges.

## The code

| Folder | |
| --- | --- |
| `spec/` | the rules |
| `spec/proposal/` | proposals, not coded yet |
| `src/engine/` | plays a page. It knows nothing of the browser nor of the terminal |
| `src/shell/` | what is around a page, the same on the site and in the terminal |
| `src/site/` | the site, that starts at `index.html`. `offline.js` keeps it on the device |
| `src/terminal/` | the terminal |
| `pages/` | the examples that come with nfox, two tools among them: `draw` and `code` |
| `types/` | what editors read to know the names of a page |
| `vendor/quickjs/` | the engine of JavaScript that runs the code of pages |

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
