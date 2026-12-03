# Build progress

Working memory for the v0.1–v0.3 build (plan phases 1–8). When resuming, read
[PLAN.md](PLAN.md), this file and [DECISIONS.md](DECISIONS.md) first.

## How to run the gate

Node ≥ 22.17 is required (SvelteKit 3). Docker must be running (throwaway Postgres + S3 for tests).

```sh
npm ci
npm run gate        # check + lint + vitest (unit, int-sqlite, int-postgres, coverage) + build + e2e (both DBs)
```

Pieces: `npm run check` (svelte-check, strict TS) · `npm run lint` (Prettier + ESLint + i18n check) ·
`npm run test:coverage` · `npm run build` · `npm run test:e2e`.
`KEEP_TEST_SERVICES=1` keeps the test containers between runs.

---

## Phase 1 — Skeleton ✅

Checklist (PLAN.md › Phases 1, Architecture › Dual DB rules, Repo layout):

| Requirement                                            | Where                                                      | Tested by                                                                                                                                                  |
| ------------------------------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repo + SvelteKit (adapter-node) + TS strict            | `vite.config.ts`, `tsconfig.json`                          | `npm run check`                                                                                                                                            |
| Kysely dual-dialect factory (SQLite default, Postgres) | `src/lib/server/db/kysely.ts`                              | `tests/integration/migrations.test.ts` (runs on both)                                                                                                      |
| Migrations, portable types only, full v1 data model    | `src/lib/server/db/migrations/0001_init.ts`, `schema.ts`   | `migrations.test.ts` (tables, seed, FK, type round-trip)                                                                                                   |
| Units table seeded                                     | `src/lib/server/db/units-seed.ts`                          | `migrations.test.ts` › seeds the unit table                                                                                                                |
| Env-var config with defaults                           | `src/lib/server/config.ts`                                 | `tests/unit/config.test.ts`                                                                                                                                |
| Paraglide i18n wiring (catalog `messages/en.json`)     | `vite.config.ts`, `project.inlang/`, `src/hooks.server.ts` | `tests/e2e/skeleton.e2e.ts` (heading + title from catalog, `lang=en`)                                                                                      |
| Lint check failing on hard-coded UI strings            | `scripts/check-i18n.js`, `npm run lint`                    | `tests/unit/i18n-lint.test.ts` (bad fixture fails, CLI exits 1)                                                                                            |
| CI matrix sqlite \| postgres                           | `.github/workflows/ci.yml`                                 | not run on GitHub (no push, D-16); same commands run locally                                                                                               |
| Multi-arch Dockerfile (amd64/arm64)                    | `Dockerfile`                                               | amd64 built + run (`/healthz` ok, non-root, SQLite on volume); arm64 built (cross-build, no QEMU) but NOT executed: this Docker Desktop has no QEMU binfmt |
| Health endpoint                                        | `src/routes/healthz/+server.ts`                            | `skeleton.e2e.ts`                                                                                                                                          |

Test counts (phase 1): unit 9 · int-sqlite 6 · int-postgres 6 · e2e 2 × 2 DBs.

Deviations: none from the plan. Decisions D-01…D-18 recorded.
