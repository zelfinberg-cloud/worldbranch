# worldbranch

CLI for [WorldBranch](https://github.com/zelfinberg-cloud/worldbranch): run an AI agent or app against a branch of your SQLite data, files and outbound HTTP, review the signed Effect Diff of every production mutation it attempted, then promote only what you approve.

```bash
npx worldbranch init --example northwind   # simulated sample project
npx worldbranch run -- node agent.mjs
npx worldbranch diff
npx worldbranch promote --approve all      # add --http to replay captured HTTP requests
npx worldbranch verify
```

Commands: `init`, `run`, `runs`, `diff [--json]`, `promote --approve all|<ids> [--reject <ids>] [--decisions file] [--http] [--allow-blocked]`, `verify [paths]`, `keygen`, `mock`. Node 22.13+. Apache-2.0.
