# QuickJS

`quickjs.wasm` is the engine that runs the code of pages: [QuickJS](https://github.com/bellard/quickjs), version 2025-09-13, commit `f1139494`. nfox did not write or build it.

It comes unchanged from the package `@jitl/quickjs-wasmfile-release-sync`, version 0.32.0, on npm, where it is `dist/emscripten-module.wasm`. That package is part of [quickjs-emscripten](https://github.com/justjake/quickjs-emscripten), whose `c/interface.c` describes the functions that it offers. `src/engine/quickjs.js` calls them.

It is here, and not in the dependencies, so that the site and the terminal have the same bytes with nothing to install. A test checks its SHA-256.

QuickJS and quickjs-emscripten are under the MIT licence: see [`LICENSE`](LICENSE).
