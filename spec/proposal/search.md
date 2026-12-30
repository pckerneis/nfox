# Proposal: how a page looks for others

**Agreed, not coded.** [`README.md`](README.md) says how proposals work.

Rule P10 of [`platform.md`](../platform.md) says that a page can look for published pages by criteria, so that anyone can make their own list of new pages, gallery or index. This file says how. It comes with the spaces, and completes [`api.md`](../api.md).

```js
/* nfox 1 */
/* drawing

 NEW GAMES

 ####################
 ####################
 ####################
*/
let list = []

every(60 * 8000, async () => {
    list = await pages.find({ tag: "game", sort: "new", limit: 3 }) ?? list
})
show("####################", (t, x, y) => list[y - 3]?.name ?? "")
touch("####################", (t, x, y) => list[y - 3]?.address)
```

When it opens, then every minute, this page asks for the last three games. Each line of `#` shows the name of one, and opens it when it is touched. The first of these lines is line 3 of the drawing, hence `y - 3`.

## What to ask

- **R1** `pages.find(criteria)` gives a promise of a list of published pages. A page needs no touch to ask, so a list fills itself when it opens.
- **R2** `pages.read(address)` gives a promise of the whole text of one published page, so that a gallery can show its drawing. That page does not run.
- **R3** All the criteria are optional, and a page has to meet all those given. An unknown name or a wrong value is a mistake.

| Criterion | Pages that |
| --- | --- |
| `by` | are in the space of this username |
| `name` | have this text in their name, whatever the capitals |
| `tag` | have this tag (P11) |
| `remixOf` | are remixes of the page at this address |
| `after`, `before` | were first published after, or before, this date: a `Date`, or its number |

| How to give them | |
| --- | --- |
| `sort` | `"new"`, by first publication, at first; `"changed"`, by last change; `"name"` |
| `limit` | how many, 20 at first, 50 at most |
| `skip` | how many to leave out at the start, to turn the pages of a list, 1,000 at most |

## What comes back

- **R4** Each page of the list has these fields, and no other. The list and its fields are the page's own: it can change them.

| Field | |
| --- | --- |
| `address` | `/username/page`, ready for `touch` |
| `by`, `name` | its two parts |
| `tags` | a list of texts |
| `published`, `changed` | dates, as the numbers of `Date` |
| `remixOf` | the address of the original, or `null` when there is none or it was deleted |
| `locked` | `true` when it has a password |

- **R5** The answer is the same for everyone. It never depends on who asks, so a page learns nothing about the account of the person (O2).
- **R6** A locked page is found, with `locked` set. `pages.read` gives `null` for it, even to someone who has the password (M3). An author who wants no trace of a page leaves it out of searches (P12).
- **R7** A page that is hidden, or whose account is suspended, is not found, even by its author. For `pages.read`, it does not exist.
- **R8** `null` means no answer: no network, too many questions, or, for `pages.read`, no such page. It is never a mistake, and a page goes on without it.
- **R9** An answer arrives between two pictures, as a touch does. It can be up to a minute old.

## Limits

- **R10** One person asks at most 120 times a minute, `find` and `read` together, whatever the pages.
- **R11** `criteria` holds at most 300 characters in all.

## Keeping a draft where it is

A tool holds a page that may be a draft (`file.text`), and P5 says that a draft stays on the device. Criteria leave the device, so a tool could put pieces of a draft in them. Blocking searches after `file.open` would not be enough: a page can keep a text in `memory` and ask the next time. So the aim is that whatever leaves reaches nobody.

- **R12** Criteria and addresses go to the server of nfox and nowhere else. It uses them to answer, and does not keep them.
- **R13** Nothing that a search, a reading or a visit changes can be seen by a page or by another person. So there is no public count of visits: opening one page or another would be enough to spell a text out.
- **R14** What a link says to a page (P7) is not sent to the server when the page is opened.

What remains: someone who controls the server could see the criteria pass. A person can always play a tool without a network.

## Left out on purpose

- Searching inside the drawing or the code: `pages.read` allows it on a small list, and a wide search costs more than it brings.
- Popular pages, votes and favourites: see "Not now" in `platform.md`, and R13.
