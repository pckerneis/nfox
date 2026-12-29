import { readFileSync } from "node:fs";

/** QuickJS, from the folder of nfox. */
export const quickjs = new WebAssembly.Module(readFileSync(new URL("../../vendor/quickjs/quickjs.wasm", import.meta.url)));
