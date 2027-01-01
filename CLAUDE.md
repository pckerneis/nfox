# Working on nfox

- `spec/platform.md` has the rules of the platform. Read it before changing what nfox does, and change the rule before the code, in the same pull request.
- The other files of `spec/` are listed at its top. The same goes for them.
- `spec/proposal/` holds what is not coded yet, agreed or only a draft. Do not write code for a draft before it is agreed. Its `README.md` says how a draft becomes rules.
- The files of `spec/` stand on their own: no history and no struck rule.
- Each rule that is coded has a test whose name starts with its number.
- The files of `test/links/` are links that people may have: add some, never change nor remove one. When one no longer plays the same, the code is wrong, or the version of pages has to grow (F6, F39).
- The code is written from the specs, and is not copied from anywhere else.
- Plain JavaScript modules, no build step. Types go in JSDoc comments, and `npm run types` checks them.
- `npm test` runs all the tests, with nothing to install.
- Run `npm run check` before each commit: tests, types and lint. `npm run format` fixes the format. Biome formats JavaScript and JSON only: the examples of `spec/` keep their own layout.
- Everything in this repository is in English: code, documents, commits, pull requests.
- Name nobody in documents. Write "the administrator" or "the author".
