# What is around a page

This file says what the shell does. [`platform.md`](platform.md) says how to use these files.

The shell does as little as possible: it lists pages, plays them, asks the person, and keeps their pages. Everything else is a page (I1), made by the administrator or by anyone.

## One shell

- **E1** The shell is the same on the site and in the terminal: same lists, same questions, same words, same keys.
- **E2** All that it shows is made of the characters, the font and the colours of [`screen.md`](screen.md), on the same grid as pages. On the site, no button, menu, field or window of the browser is seen.
- **E3** The shell has no tool to draw, code, mix colours, import or export. Those are tool pages (O1), or the editor of one's choice (T12).
- **E4** What the shell shows can never be taken for a page, nor the other way round: its last line, or the whole screen for a question, is out of reach of pages.

## The list

- **E5** The shell lists the pages of the device, the last changed first, then the examples that come with nfox.
- **E6** Examples include at least one tool that draws and one that writes code, so that a page can be made on the site alone.
- **E7** Without a network, nfox opens, and the pages of the device can be played.
- **E18** Lists and questions are 60 columns wide at most, in the middle of the screen, as a page is. A narrower screen is filled, except one column on each side. A list that is too high scrolls under its title, with a bar (E22).
- **E19** A site made of one's own pages (T16) opens on its page `home`. Escape leads from there to the list, where these pages take the place of the examples.
- **E21** The author of such a site can choose how high its characters are, from 16 to 64 pixels of the browser. It is 16 when they do not. On a screen too narrow for 60 columns of that size, characters are smaller, as far as 16: a phone shows as much of a page as on any other site. The author can also say how many columns every screen shows at least, from 20 to 200. Characters are then as small as it takes, even less than 16, but never less than one pixel of the screen for one of the font. The font is then enlarged by the largest whole number that leaves these columns, which often shows a few more. When that would make characters more than a fifth smaller than they could be, they fill the width of the screen with exactly these columns instead, and the edges of their pixels are softened, so that strokes keep the same weight. What counts is the width of the screen, not of the window, and the shorter side of a touch screen, so that turning it changes nothing. The zoom of the browser can then show fewer columns.

## Playing

- **E8** A page has the whole screen, except one line at the bottom, or three on a touch screen, where a finger has to find it. It is never deformed. Characters have the same size for all pages, lists and questions, whatever the size of the page or of the window: a smaller page is centred, and a larger one scrolls (E22). That size is the one of the terminal, or on the site 8 by 16 pixels of the browser unless its author chose larger ones (E21), so that the zoom of either changes it. The font is enlarged by the nearest whole number, but on some narrow screens (E21).
- **E22** When a page or a list is higher than its room, a bar in the last column of the screen says which part is shown: `█` in light grey for that part, `░` in dark grey for the rest. `█` touches an end of the bar only when the page or the list is at that end. A page that leaves the last column free has the bar all the time, and the mouse can drag it. Over a page that uses this column, the bar comes for one second when the page opens or scrolls, and what is touched there is the page. A finger drags the page or the list, never the bar.
- **E9** The last line gives the name of the page, the keys that it uses, and messages: mistakes with their line (J16), keys that are not in the drawing (N11), characters that do not exist (F14).
- **E10** The four arrows are the cross, X or space is A, and the key left of X is B. Keys go by their place, whatever the layout. On a touch screen, a pad drawn with characters shows the buttons that the page has read, and no other: under the page, or on both sides of it when the screen is wider than high. Several fingers can hold several buttons, and one between two arrows holds both. The last line then says where to touch, and not which keys to press.
- **E11** Tab goes from one text of `touch` to the next, and Enter touches it. Escape goes back, and so does the browser when it goes back. The page before is as it was left, for the last 10 at least.
- **E12** A menu, open by the key M or by touching the last line, has what can be done with a page: turn the sound off, start again from `t` = 0, share a link, remix, rename, delete, copy its text, forget its memory (K3). What cannot be undone is asked first.

## Questions

- **E13** When a page calls `file.open`, the person picks one page or none. On `file.save`, they see the page to be saved, then replace the one that was opened, keep it under a new name, replace another page of the device, or refuse. Replacing another page is asked twice. nfox remembers which page of the device was opened or saved last, for each page that asks (N43).
- **E14** A question covers the page, which receives nothing meanwhile.
- **E23** When a page that has `audio` opens in a browser before the person did anything, a question comes first, with the name of the page: it says that the page has sound, and to touch the screen or press a key. Any touch, button or key starts the page from `t` = 0, except Escape, which goes back. This gesture does nothing else. The question does not come again until nfox is loaded again.
- **E20** When a page leads out of nfox (P16), the person sees the whole address, then goes there, copies it, or stays. A page that comes with nfox, or with the site (T16), leads there at once. The address opens in the browser, beside nfox, which stays as it is. When the device cannot open it, the person is told, and can copy it.

## Sharing

- **E15** A share link (F30, F31) opens the page at once, or after one gesture when it has sound (E23). The page is not kept on the device until the person remixes it.
- **E16** Making a link warns when it is longer than 2,000 characters, as some apps cut it, and refuses beyond 32,000: the text of the page can be sent instead.
- **E17** Making a link with a password says that nobody can find a lost password again.
