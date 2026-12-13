<p align="center"><img src="apps/web/public/icon.svg" width="72" alt="WorldBranch logo"></p>

<h1 align="center">WorldBranch</h1>

<p align="center"><strong>Sandboxes isolate code. WorldBranch isolates consequences.</strong><br>
Run an AI agent (or any Node app) against a branch of your production state, review a signed diff of every side effect it attempted, and promote only what you approve.</p>

<p align="center">
  <a href="https://github.com/zelfinberg-cloud/worldbranch/actions/workflows/ci.yml"><img src="https://github.com/zelfinberg-cloud/worldbranch/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/zelfinberg-cloud/worldbranch/actions/workflows/security.yml"><img src="https://github.com/zelfinberg-cloud/worldbranch/actions/workflows/security.yml/badge.svg" alt="Security"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="Apache-2.0"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A522.13-339933" alt="Node 22.13+">
  <img src="https://img.shields.io/badge/deps-3%20runtime-informational" alt="3 runtime dependencies">
</p>

<p align="center"><img src="artifacts/diff.png" alt="Effect Diff viewer: 48 captured side effects, 41 blocked by policy, per-effect approve and reject" width="900"></p>

> **Demo video (35 s):** attached to the [v0.1.0 release](https://github.com/zelfinberg-cloud/worldbranch/releases/tag/v0.1.0) as `worldbranch-demo.mp4`. Everything in it is a **simulated** demo: Northwind Outfitters is a fictional shop and its "AI agent" is a scripted stand-in. No model is called.

## Why

Code sandboxes (E2B, Modal, containers) stop an agent from breaking the machine it runs on. They do nothing about the **refund it issues, the rows it deletes, or the email it sends**. Those are the mistakes that hurt.

WorldBranch puts a parallel world between the agent and production:

```
Production state ──► Isolated branch ──► Agent execution ──► Effect Diff ──► Validation ──► Approved promotion
```

## Quickstart

```bash
# try the bundled simulated example (fictional shop + scripted agent)
npx worldbranch init --example northwind
npx worldbranch mock --port 3490 &          # simulated production services (optional, for HTTP promotion)
npx worldbranch run -- node agent.mjs       # agent runs against a branch; nothing touches production
npx worldbranch diff                        # review the signed Effect Diff
NORTHWIND_STRIPE_AUTH="Bearer sk_sim_northwind_demo" npx worldbranch promote --approve all --http
npx worldbranch verify                      # signatures + receipt hash chain
```

What you will see: 48 side effects captured (43 SQL rows, 2 files, 3 HTTP calls). The policy blocks 41 of them: the agent's `DELETE FROM sessions` with no `WHERE` clause (40 rows) and a telemetry POST to a denied host. Promotion applies the 7 clean effects (a refund row, an order status, a customer note, two help-centre files, the refund API call and the customer email) and writes a signed receipt.

> npm packages are prepared at 0.1.0 but not published yet. Until then, clone the repo and use `node packages/cli/dist/index.js` in place of `npx worldbranch`.

### Use it on your own project

```bash
npx worldbranch init        # writes worldbranch.json + policy.json
```

```json
{
  "project": "my-app",
  "sqlite": ["data/app.db"],
  "fs": ["content"],
  "http": {
    "allow_get": ["api.example.com/public"],
    "adapters": { "stripe": ["api.stripe.com"], "email": ["api.postmarkapp.com"] },
    "credentials": { "api.stripe.com": { "authorization": "env:STRIPE_AUTH" } }
  },
  "policy": "policy.json"
}
```

Then `npx worldbranch run -- node your-agent.js`. Your agent code stays unchanged.

## How it works

| Component | What it does |
| --- | --- |
| **Branch engine** | Snapshots each declared SQLite database with `VACUUM INTO` and copies each declared folder (reflink where supported) into `.worldbranch/runs/<id>/base` (immutable reference) and `world` (the branch). |
| **Effect interceptor** | Loaded into every Node process via `NODE_OPTIONS=--import`. Redirects `node:fs` / `node:fs/promises` paths and `node:sqlite` databases into the branch, logs every SQL statement, and wraps `fetch`: mutating requests are captured, GETs pass only when allowlisted. Writes outside declared roots are reported. |
| **Simulation adapters** | Answer captured requests realistically and deterministically: Stripe-like (refunds, customers, charges…), email (queued message ids), and a generic 202. Credentials are redacted from the diff. |
| **Effect Diff** | `worldbranch.diff.v1`: row-level SQL changes with before/after images, file changes with line counts and inline text, captured HTTP requests with simulated responses, denied egress, statements. RFC 8785 canonical JSON, SHA-256, Ed25519 signature. |
| **Validation** | Policies block `DELETE`/`UPDATE` without `WHERE`, too many rows per table, protected tables, schema changes, denied hosts, too many requests, secret paths, too many files. |
| **Promotion engine** | Applies approved, policy-clean effects with optimistic concurrency: a row or file that changed in production since the branch was taken is reported as a **conflict**, never overwritten. HTTP effects are replayed only with `--http`, with an `Idempotency-Key` and credentials re-injected from the environment. |
| **Receipt journal** | `worldbranch.receipt.v1`, one signed receipt per promotion, each committing to the SHA-256 of the previous one. Edits, deletions and reordering fail `worldbranch verify`. |

### Policy rules (`policy.json`)

```json
{
  "schema": "worldbranch.policy.v1",
  "name": "default",
  "rules": {
    "sql_no_unbounded_write": true,
    "sql_max_rows_per_table": 25,
    "sql_protected_tables": ["payments_ledger"],
    "sql_allow_schema_changes": false,
    "http_deny_hosts": ["*.analytics.example"],
    "http_max_requests": 50,
    "fs_deny_paths": [".env", "secrets/**", "**/*.pem"],
    "fs_max_files_changed": 100,
    "warn_unmanaged_writes": true
  }
}
```

## Web app

A self-hosted review dashboard (Next.js 16, React 19, Tailwind 4, SQLite) for teams:

- **Runs:** every branch run, with captured, blocked and promoted counts. Import any signed `diff.json` from the CLI (the signature is checked first).
- **Effect Diff viewer:** SQL rows with changed cells highlighted, side-by-side file diffs, captured HTTP requests next to their simulated responses. Approve or reject each effect, then promote, or download a decisions file for `worldbranch promote --decisions`.
- **Policy editor** with a live preview against the latest run.
- **Receipt journal** with chain status, and a **Verify** page for diffs, receipts and journals.
- **Settings & billing:** Paddle as merchant of record. Checkout returns `503` until `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET` and price ids are set. The webhook verifies HMAC-SHA256 signatures with timestamp tolerance and stores events idempotently.

```bash
pnpm install && pnpm build && pnpm start      # http://localhost:3400, seeded with two simulated runs
```

| Landing | Runs | Journal |
| --- | --- | --- |
| ![Landing](artifacts/landing.png) | ![Runs](artifacts/dashboard.png) | ![Journal](artifacts/journal.png) |
| **Policy** | **Verify** | **Settings & billing** |
| ![Policy](artifacts/policy.png) | ![Verify](artifacts/verify.png) | ![Settings](artifacts/settings.png) |

Security: per-request CSP nonces with no third-party origins, same-origin checks on every state change (or a bearer token via `WORLDBRANCH_ADMIN_TOKEN`), strict JSON parsing with size and depth limits, rate limiting, and no stack traces in error responses.

## GitHub Action

```yaml
- uses: zelfinberg-cloud/worldbranch/packages/action@v0.1.0
  id: wb
  with:
    command: node scripts/agent-task.mjs
    working-directory: .
    fail-on-blocked: "true"
- uses: actions/upload-artifact@v4
  with:
    name: effect-diff
    path: ${{ steps.wb.outputs.diff-path }}
```

The Action posts the Effect Diff as a job summary and exposes `run-id`, `effects`, `blocked`, `promotable`, `diff-path` outputs. It never promotes anything.

## Honest limitations

- **There is no universal rollback.** Promotion applies effects to real systems. Once an approved API call has been sent, undoing it is up to that API.
- **Arbitrary APIs can't be simulated generically.** V1 ships three adapters (Stripe-like, email, generic 202). An agent that depends on a specific response shape from an unknown API may behave differently in the branch.
- **Interception is Node-level.** `fetch` (undici), `node:fs` and `node:sqlite` are covered. `node:http`/raw sockets, the standalone `undici` package's own dispatcher, native database drivers, Postgres and non-Node processes are **not** intercepted yet. File writes outside declared roots are flagged as warnings, not isolated.
- **Branches are copies.** Fine for app-sized SQLite files and content folders, not for multi-gigabyte state.
- **Schema changes (DDL) are reported, never promoted automatically.** Inserts into tables without a primary key are reported but not promotable.
- The Northwind demo, its agent, customers and charges are fictional. Simulated runs are signed with a **public demo key**, which proves integrity, not identity.

## Packages

| Package | Description |
| --- | --- |
| [`worldbranch`](packages/cli) | CLI: `init`, `run`, `runs`, `diff`, `promote`, `verify`, `keygen`, `mock` |
| [`@worldbranch/core`](packages/core) | Branch engine, interceptor (`@worldbranch/core/preload`), adapters, policy, signing, promotion, journal |
| [`packages/action`](packages/action) | GitHub Action (bundled `dist/` is committed) |
| [`apps/web`](apps/web) | Review dashboard |

## Development

```bash
pnpm install
pnpm build && pnpm typecheck && pnpm test     # unit + integration (core, CLI, Action, web API)
bash scripts/demo-cli.sh                      # end-to-end CLI demo against the mock production services
pnpm --filter @worldbranch/web exec playwright install chromium
pnpm test:e2e                                 # Playwright; writes 2880×1800 screenshots to artifacts/
pnpm audit                                    # 0 known vulnerabilities at release time
```

Recording the demo video: `pnpm start` on a fresh database, then `node apps/web/record-demo.mjs` and `ffmpeg -ss 1 -i artifacts/.rec/*.webm -vf scale=1280:720,fps=30 -c:v libx264 -crf 20 -pix_fmt yuv420p -movflags +faststart artifacts/worldbranch-demo.mp4`.

## License

[Apache-2.0](LICENSE) © 2026 Zelfinberg Studios
