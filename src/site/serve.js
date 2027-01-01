// Shows the site on this computer, to work on it: `npm start`.

import { readFile } from "node:fs/promises";
import { serve } from "../node/server.js";

const ROOT = new URL("../../", import.meta.url);
const port = Number(process.env.PORT || 8000);

await serve(port, path => readFile(new URL(path, ROOT)));
process.stdout.write(`nfox is at http://localhost:${port}/\n`);
