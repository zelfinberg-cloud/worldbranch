# @worldbranch/core

Effect-isolation runtime for AI agents: branch SQLite databases and folders, intercept `fetch` side effects, produce a signed **Effect Diff** (RFC 8785 JCS + SHA-256 + Ed25519), enforce policies and promote approved effects with a hash-chained receipt journal. Part of [WorldBranch](https://github.com/zelfinberg-cloud/worldbranch).

```ts
import { loadConfig, loadPolicy, createBranch, runInBranch, collectDiff, promote, readJournal, generateKeyPair } from "@worldbranch/core";

const config = loadConfig(".");
const session = createBranch(".", config, { label: "nightly agent" });
const exitCode = await runInBranch(session, ["node", "agent.js"]);   // loads @worldbranch/core/preload
const { privateKey } = generateKeyPair();
const diff = collectDiff(session, { policy: loadPolicy(".", config), privateKey, exitCode });
console.log(diff.summary); // { total, sqlite, fs, http, blocked, promotable }
```

Node 22.13+ (uses `node:sqlite`). Apache-2.0. See the [main README](https://github.com/zelfinberg-cloud/worldbranch#honest-limitations) for what is and isn't intercepted.
