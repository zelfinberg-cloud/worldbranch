// Bundles the action (and the effect-interceptor preload it injects) into self-contained ESM files.
import { build } from "esbuild";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const common = { bundle: true, platform: "node", target: "node22", format: "esm", legalComments: "none", banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } };
await build({ ...common, entryPoints: [join(root, "src", "main.ts")], outfile: join(root, "dist", "index.js") });
await build({ ...common, entryPoints: [join(root, "..", "core", "src", "preload.ts")], outfile: join(root, "dist", "preload.js") });
console.log("action bundled to dist/index.js + dist/preload.js");
