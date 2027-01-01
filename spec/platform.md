# The nfox platform: rules

This file says what the platform must do. The code follows it, never the other way round.

| File | Rules | What it says |
| --- | --- | --- |
| `platform.md` | I, A, P, O, K, M, Q, S, H, T | what nfox is, and what it lets people do |
| [`format.md`](format.md) | F | how the text of a page is read and written |
| [`api.md`](api.md) | N, J | what the code of a page can do |
| [`screen.md`](screen.md) | C | characters, font, colours and sound, to the pixel and the byte |
| [`shell.md`](shell.md) | E | what is around a page: list, questions, keys, links |
| [`proposal/search.md`](proposal/search.md) | R | how a page looks for others: agreed, not coded yet |

## How to use it

- A rule is short, and can be checked with a yes or a no. Those of part I are the exception: they say where nfox goes, and the others follow from them.
- Its number never changes and is never used again. A rule that is dropped is removed: the history of the repository keeps it.
- All the rules of these files are decided. What is not coded yet and has a file of its own is in [`proposal/`](proposal/README.md), agreed or only a draft: do not write code for a draft before it is agreed.
- To change what the platform does, change the rule first, in the same pull request as the code.
- Each rule that is coded has at least one test, whose name starts with its number: `Q1: a sixth page in 24 hours is refused`.
- The examples show what they say: tests run them as they are written here.
- Numbers such as limits are settings. Each is written in one rule, and in one place in the code.

## Words

- **Page**: one text, with a header, a drawing, its colours and its code.
- **Header**: the comment at the top of the file of a page. It has the version of nfox, the author and a description.
- **Drawing**: the characters that a page starts from, in a comment of its file. The code changes what is shown, never the drawing.
- **Key**: a piece of the drawing, that the code names between quotes to act on it, as in `show("###", 42)`.
- **Space**: all the pages published by one person, under their username.
- **Shell**: what is around a page (list, questions, account), on the site or in the terminal. A page cannot see it.
- **Tool**: a page made to change another page.
- **Remix**: to make a copy of one's own of a page.
- **Device**: the browser, or the computer for the terminal, where a person uses nfox.
- **Administrator**: whoever runs nfox.

## I. Identity

A cyberspace built by those who live in it: everyone has a space, pages lead to one another, some of them are tools. A closed universe with no end to what it can hold, and doors that lead out of it.

- **I1** Everything follows the same system. What can be a page is a page.
- **I2** A page is written in JavaScript, and gives only characters, 16 colours at a time and sound.
- **I3** nfox has something cryptic, for the initiated: passwords, hidden doors, locks to crack in the code. The mystery is inside, not at sign-up (A4).
- **I4** nfox stands on its own. It shares no accounts, database or pages with any other site.
- **I5** The text of a page is a JavaScript file that any editor understands. What the page says of itself is in a comment at the top. The drawing and the maps of its colours are in comments of their own. The site, the terminal, the links and the tools have this one format.

## A. Access

- **A1** Anyone can read a published page, without an account, unless it is locked (see M).
- **A2** People write only in their own space. There are no roles, no groups and no shared rights.
- **A3** An account is needed only to publish or to report. Playing, drawing, coding and remixing are open to all.
- **A4** Anyone can create an account and publish, with no invitation and no approval.
- **A5** People sign in with a link received by email, without a password. The account belongs to nfox alone.
- **A6** Rights are checked by the database. A request sent without the site is refused in the same way.

## P. Pages and addresses

- **P1** A published page has an address: `/username/page`.
- **P2** A page can lead to the page of anyone.
- **P3** A link to a page that is missing or hidden shows a "nothing here" page, never an error.
- **P4** After a username or a page name changes, the old address still leads to the page.
- **P5** A draft stays on the device. Publishing is an explicit act.
- **P6** A remixed page goes to the space of the person who remixes it, with a link to the original. The original does not change.
- **P7** A link can tell something to the page it opens, as a web address does: `/username/page?key=7`. Anyone can write such an address: it is not a secret.
- **P8** Every published page can be remixed: its author cannot refuse. Its licence is CC BY 4.0, which the author is told before publishing.
- **P9** Deleting an account deletes its pages. Their remixes stay, and say that the original was deleted.
- **P10** A page can look for published pages by criteria. nfox has no list of new pages of its own: lists, galleries and the like are pages, that anyone can make. [`proposal/search.md`](proposal/search.md) says how.
- **P11** An author can give a page up to 5 tags when publishing, and change them later. A tag has 1 to 20 small letters, digits or `-`.
- **P12** An author can leave a page out of searches. It still opens at its address, for whoever finds the door (I3), and the administrator still finds it.
- **P13** The name of a page has 1 to 40 characters, without `/`, `#`, `?`, `%`, `\` or `:`. Two pages of a space, or of a device, never have the same name.
- **P14** A username has 2 to 20 small letters, digits or `-`. Nobody else can ever take one that was used, even after its account is deleted: P4 would lead to a stranger.
- **P15** In a page, `/page` leads to a page of the same space, or of the same device, and `/username/page` to the page of anyone.
- **P16** A page can lead out of nfox, to a web address that starts with `https://`. It is a door for the person: the page reads nothing there, and is not told whether they went.

## O. Tools

- **O1** A page can be a tool. All the editing tools of nfox are pages: the shell has none (E3).
- **O2** A page has no rights, and never sees the account of the person.
- **O3** Of the pages of the device, a tool receives only the one that the person chooses to hand to it. It receives it again the next times, as it is then, until the person chooses another one. Any page can read what is published (R2).
- **O4** No page is saved or published without a confirmation shown by the shell. What a page keeps for itself (K1) is saved without asking.

## K. Memory

- **K1** A page can keep something for the next time, for one person. It stays on the device of that person, and needs no account.
- **K2** A page reads and writes only its own memory. A remix starts with an empty one.
- **K3** The person can make a page forget what it keeps, at any time. It then no longer has the page that was handed to it (O3) either.

## M. Passwords

- **M1** The administrator can read every published page. None is encrypted.
- **M2** An author can lock a page with a password. It protects the page, not an account.
- **M3** Without the password, a visitor sees that the page exists, but receives neither its drawing nor its code.
- **M4** Before locking a page, its author is told that it stays open to the administrator.
- **M5** Tries are limited: 10 per hour and per page, for one visitor.
- **M6** The author can change or remove the password at any time.
- **M7** A share link can be encrypted with a password: the page is in the link, and nothing is hosted.
- **M8** Whoever has the password of a page can remix it. The remix starts with the same lock, which its author can change or remove.

## Q. Limits

- **Q1** A person publishes at most 5 new pages in any 24 hours.
- **Q2** A space holds at most 50 pages.
- **Q3** Changing a published page does not count for Q1.
- **Q4** Deleting a page makes room for Q2, but not for Q1.
- **Q5** Drafts and share links are not limited.
- **Q6** A person saves at most 60 changes to published pages per hour.
- **Q7** The text of a published page (F1) weighs at most 64 KiB in UTF-8.
- **Q8** The administrator can change these limits for one person.
- **Q9** A page keeps at most 16,000 characters of JSON for one person.
- **Q10** A link tells at most 1,000 characters to the page it opens, counted after its `?`.
- **Q11** An address that leads out of nfox (P16) has at most 500 characters, so that a question can show it whole.

## S. Moderation

- **S1** Every published page can be reported.
- **S2** The administrator can hide a page. Only its author still sees it, marked as hidden.
- **S3** The administrator can suspend an account. Its space is hidden, and it can no longer publish.
- **S4** The administrator has the list of reports, and the list of recently locked pages.
- **S5** The administrator can close sign-ups, then open them again.
- **S6** Sign-ups open only once the site has a domain name of its own. Until then, it is built at the address of GitHub Pages.

## H. Home

- **H1** The home is an nfox page, made by the administrator, that leads to a selection of pages.

## T. Terminal

- **T1** A page never depends on the browser: the same text plays elsewhere, unchanged.
- **T2** nfox can also be played in a real terminal, with the mouse and the keyboard.
- **T3** A command line, inside nfox, goes to an address and gives a password. It is a tool page.
- **T4** The site and the terminal behave the same. Only the performance of the device can make a difference.
- **T5** Same page, same start, same gestures at the same moments: both give the same characters, the same colours and the same bytes of sound. A shared test checks it. The start is the date and its time zone, the seed of `Math.random`, the memory (K1), the page that was handed to it (O3), what the link says (P7), and the answers to searches with the time `t` when each arrived (R9).
- **T6** All that the site does can be done in the terminal: play, draw, code, publish. A feature is finished only when it is in both.
- **T7** The terminal plays sound, at 8 kHz like the site (C10), with a program of the computer. A page that opens waits for this program to start (C12). What a page plays while the program starts again is not heard, and does not make the rest late. A program that stops playing is started again.
- **T8** Pressing, holding and releasing a button work as on the site, in terminals that report the release of a key.
- **T9** Drawings use the font of nfox, to the pixel, in terminals that show images. Elsewhere, that of the terminal.
- **T10** When a terminal does not allow T8 or T9, nfox comes as close as it can, says so at the start, and names terminals that do.
- **T11** People can come in through `ssh`. Only once there are spaces to visit. Sound does not go through: it is the exception to T4.
- **T12** A page on this computer can be written in any editor. In the terminal, it plays again as soon as its file is saved. While it has a mistake, its last good version stays, and the mistake is shown.
- **T13** One command makes the share link of a page or of a file, the same as on the site. Once there are spaces, a command publishes too.
- **T14** nfox gives editors a file of types, that describes every name a page can use. In the folder of pages, they find it by themselves. nfox writes it in a folder that has a page that starts as in F5, or when it writes a page there. Any other folder stays as it is.
- **T15** For sound, T5 holds when `audio` depends only on `t`. What `every`, `touch` and `drag` change is heard at most 0.2 seconds later, at a moment that can differ between two devices (N31).
- **T16** One command makes a site out of a folder of pages, ready for any host of files. It has these pages and no example, and opens on the one named `home` (E19). Its author can choose its title, the size of its characters and the columns that every screen shows at least (E21), in a file `site.json` next to the pages, `{ "title": "My site", "fontSize": 24, "minColumns": 48 }`. All are optional. A file that is not JSON, or that holds anything else, is refused with the reason, and no site is made. The site goes to the folder that the person names, which cannot be that of the pages.
- **T17** The command that opens nfox can be given the web address of the file of a page, that starts with `https://`. The page opens at once, and is not kept on the device until the person remixes it. What it keeps (K1) goes with its address, even when its text changes there. It is a text in UTF-8 of at most 4 MiB, named after the end of the address. The address where GitHub shows a file works too. When there is no such file, nfox says why and does not open. T13 takes such an address too.
- **T18** One command makes a page out of an XBIN file (`.xb`), a text screen of the VGA drawn in an editor such as Moebius or PabloDraw, compressed or not. The page goes to the folder of pages, under the name of the file, or that name and a number when it is taken: no page is replaced. It has the size of the picture (F15, F16), its characters and its colours. Those of the sixteen that are not the VGA's are set with `palette`, and cells that blink do so in its code, at the pace of C9. nfox keeps its own font (C4), and says so when the file has another one. When a file has 512 characters, the second half becomes `?`, which it says too. When the file ends with a SAUCE record, its author and its title become the `author` and the `description` of the header (F34). A file that is not a whole XBIN, or a picture that is too large, is refused with the reason.
- **T19** nfox works on the pages of the folder where it is run. Every command can be given another one with `--folder`, as a path from there, or a whole path: `nfox --folder pages`. All that nfox keeps is then in that folder, what pages keep (K1) included. A folder that does not exist is refused, and is not made. The other paths that a command is given start from where it is run. An option that a command does not know is refused, and nothing is done.
- **T20** One command shows the folder of pages in a browser of this computer while their author writes them, at an address that only this computer can open. With a page named `home`, it shows the site of T16, with its settings. Without one, it shows nfox as it opens everywhere, with these pages in place of the examples. It writes no file. A page that is open plays again as soon as its file is saved, as in the terminal (T12), mistakes included. When a page is added, renamed or removed, or a setting changes, the site opens again. A change that T16 would refuse for its settings or for the name of a page, or that leaves no page, is told in the terminal, and the last good site stays.
- **T21** One command makes a video of a page, with its sound, in a file `.mp4` that social networks take (H.264 and AAC, 30 pictures a second). It is computed, not filmed: no picture is missing, whatever the speed of the computer. The page plays alone from `t` = 0, as for someone who opens it for the first time: nobody touches it, it keeps nothing, and the seed of `Math.random` is always the same. The person can choose where the video starts and where it ends, and its size. When they do not, it has the first 30 seconds, and 1080 by 1920 pixels. The page is whole, in the middle, as large as it can be, and its colour 0 is around it. The sound is that of C10 and C11, and goes softly where it is cut, for 1/100 of a second. The file goes to the folder where the command is run, under the name of the page, or that name and a number when it is taken: no file is replaced. A page that has a mistake gives no video, and the mistake is told. The command needs the program `ffmpeg`, and says so when it is not there.
- **T22** One command makes an animated GIF of a page, without sound, that plays again and again. It has the size of the page, one pixel for each of its own (C1), with nothing around it, and its exact colours, also when they change. It has 25 pictures a second, as the format counts time in hundredths of a second. The page plays alone as in T21, and the person chooses in the same way where the GIF starts and where it ends. When they do not, it has the first 10 seconds. The file ends in `.gif`, and its folder, its name and what happens with a mistake are those of T21. The command needs no other program.

## Order of work

1. The engine and the terminal, with sound and buttons (T1 to T10): the list, playing, and pages written in one's own editor (T12 to T14).
2. The site, with the same shell ([`shell.md`](shell.md)), then share links, then share links with a password (M7).
3. The first tool pages: a small drawing tool and a small code editor (O1 to O4, E6).
4. Spaces, accounts, limits and moderation (A, P, M, Q, S).
5. The home (H1) and the command line (T3), as pages.
6. Other tools, as pages, by anyone. `ssh` (T11).

## Not now

Writing together in one page, guest books, favourites, comments, challenges, votes, notifications, a memory shared by all the visitors of a page, tools that read or write files of the device other than pages (import of `.ans`, export as image or XBIN).
