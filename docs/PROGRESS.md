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

## Phase 2 — Core ✅

Checklist (PLAN.md › Phases 2, Data model, Rules, Screens 2–3):

| Requirement                                                                                 | Where                                                                               | Tested by                                                                                                  |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Collections + memberships (owner/editor/viewer, last-owner guard, removal revokes tokens)   | `services/collections.ts`, `routes/c/[cid]/settings`                                | `integration/collections.test.ts`; e2e `security.e2e.ts` › viewers                                         |
| Local auth (Better Auth, hashed passwords, sessions), first user = admin, registration gate | `auth/auth.ts`, `routes/login`, `routes/register`, `routes/admin`                   | `integration/auth.test.ts` (scrypt hash, not plaintext; gate); e2e `setup.e2e-setup.ts`, `security.e2e.ts` |
| Locations tree, breadcrumb, cycle guard, QR slug + `/l/<slug>`                              | `services/locations.ts`, `routes/c/[cid]/locations`, `routes/l/[slug]`              | `integration/locations.test.ts`; e2e `inventory.e2e.ts`                                                    |
| Items (simple/batched, kit parent XOR location, tags, category, flags)                      | `services/items.ts`, `routes/c/[cid]/items`                                         | `integration/items.test.ts`; e2e `inventory.e2e.ts`                                                        |
| Batches (printed/estimated expiry, precision dates, ordering)                               | `services/batches.ts`, item page                                                    | `integration/items.test.ts`; e2e `inventory.e2e.ts`                                                        |
| Units + metric/imperial display                                                             | `services/units.ts`, item page                                                      | `unit/units.test.ts`; e2e › imperial viewer sees converted totals                                          |
| Categories / tags                                                                           | `services/taxonomy.ts`, `routes/c/[cid]/taxonomy`                                   | `integration/items.test.ts`, `trash.test.ts`                                                               |
| Attachments, local + S3 (same suite), thumbnails, upload validation                         | `services/attachments.ts`, `storage/*`, `routes/c/[cid]/attachments`, `files/[aid]` | `integration/storage.test.ts`, `attachments.test.ts` (`describe.each` local/s3); e2e `attachments.e2e.ts`  |
| HEIC → JPEG in the browser before upload                                                    | `src/lib/client/image.ts`                                                           | e2e `attachments.e2e.ts` (real HEIC fixture; stored as JPEG; raw HEIC POST → 415)                          |
| Search layer (FTS5 / Postgres FTS, one behaviour suite)                                     | `search/*`, `services/search.ts`                                                    | `integration/search.test.ts` (both providers); e2e search                                                  |
| Trash + history                                                                             | `services/trash.ts`, `services/history.ts`, `routes/c/[cid]/trash`, `history`       | `integration/trash.test.ts`; e2e `inventory.e2e.ts`                                                        |
| Membership/role on UI routes                                                                | `server/web.ts` `collectionAccess`                                                  | e2e `security.e2e.ts` (404 for non-members on pages/files/actions, 403 for viewers)                        |
| All UI strings in the catalog, Intl formatting                                              | `messages/en.json`, `src/lib/format.ts`                                             | `npm run lint` (i18n check)                                                                                |

Deviations: none from the plan. New decisions D-19…D-29.

Test counts (phase 2): unit 22 · int-sqlite 65 · int-postgres 65 · e2e 13 × 2 DBs (incl. setup).
Coverage (lines, `npm run coverage:report`): services 92.9% on SQLite run, 92.9% on Postgres run
(notify: arrives in phase 8). Gate: `npm run gate` exit 0.

Self-review notes: access checks live in one place (`src/lib/server/web.ts` `collectionAccess` →
`services/context.ts` `loadAccess`) and every service re-checks the role (`assertWrite`/`assertOwner`);
the upload endpoint checks `content-length` before reading the body and the service re-checks the size
(`services/attachments.ts` `uploadAttachment`); files are served with `sandbox` CSP + `nosniff`
(`routes/c/[cid]/files/[aid]/+server.ts`). Found and fixed during e2e: typing before hydration was lost
(D-29).

## Phase 3 — Inspections ✅

Checklist (PLAN.md › Phases 3, Rules › Next due, Screens 1, 3, 5):

| Requirement                                                                                                                                    | Where                                                                                  | Tested by                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Inspection points (many per item, checklist, interval days/months/years or none, cap_at_expiry)                                                | `services/inspections.ts`, item page, `items/[id]/points/[pid]`                        | `integration/inspections.test.ts`; e2e `inspections.e2e.ts`                                               |
| Stored `next_due`, one `recomputeDue`, called by every relevant write (inspection, point edit, batch add/edit/delete/restore, tracking switch) | `services/inspections.ts` `recomputeDue`, `services/hooks.ts`                          | `inspections.test.ts` › cap_at_expiry follows…, editing a point recomputes… (each asserts stored = fresh) |
| Rules: never inspected → created date; last + interval; cap at earliest expiry; month clamping                                                 | `services/due.ts`                                                                      | `unit/due.test.ts`                                                                                        |
| "Overdue" never stored, evaluated against the collection's today                                                                               | `services/due.ts` `dueState`, `services/dashboard.ts`                                  | `unit/due.test.ts`; dashboard test in Pacific/Auckland (date differs from UTC)                            |
| Nightly sweep + stored = fresh consistency                                                                                                     | `services/inspections.ts` `sweepDue`, `src/lib/server/scheduler.ts`, `hooks.server.ts` | `inspections.test.ts` › the sweep repairs drifted values; `unit/scheduler.test.ts` (time zones, DST)      |
| Inspect flow: checklist → result → recount → photos → save, new next due shown                                                                 | `items/[id]/points/[pid]/inspect`, `inspections/[iid]`                                 | e2e › inspection point: due on the dashboard, inspect flow…                                               |
| Point history (each inspection with result, who, notes, count, photos)                                                                         | `items/[id]/points/[pid]`                                                              | e2e (same test)                                                                                           |
| Dashboard: overdue / due soon / expiring / rotate soon / restock / needs first test                                                            | `services/dashboard.ts`, `routes/c/[cid]/+page.svelte`                                 | `inspections.test.ts` › dashboard lists; e2e › expired and expiring batches…                              |
| Roles on inspections                                                                                                                           | `assertWrite` in services; inspect page 403 for viewers                                | `inspections.test.ts` › viewers cannot…                                                                   |

Not in phase 3 by plan: kit status on the dashboard (phase 4), pinned group tiles (phase 5).

Deviations: none from the plan. New decisions D-30…D-37.

Test counts (phase 3): unit 33 · int-sqlite 80 · int-postgres 80 · e2e 16 × 2 DBs (incl. setup).

Code review (`/code-review` medium, on the phase-3 diff) — 6 findings:

| Finding                                                                           | Outcome                                                                                                      |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Recount changed stock without running the stock hook                              | fixed (`inspections.ts` calls `afterStockChange`); test › a recount runs the stock hook                      |
| Collection time-zone change left never-inspected `next_due` stale until the sweep | fixed (`collections.ts` → `recomputeDueForCollection`); test › changing the collection time zone…            |
| Point update/delete actions trusted the URL's item id                             | fixed (`pointOfRoute` → 404); e2e › point actions only work under the point's own item                       |
| Inspect history entries showed no result/point                                    | fixed (`HistoryList.svelte` summary line); e2e asserts "Test alarm · OK"                                     |
| Daily timer could fire twice for one slot / overlap the start-up sweep            | fixed (`scheduler.ts`: next run from the fired slot, `exclusive()`); `unit/scheduler.test.ts` › daily runner |
| Point restore "recomputes twice"                                                  | no change: it runs `recomputeDue` once; a point restore does not change stock, so no stock hook              |

Coverage (lines): services 93.4% on the SQLite run and 93.4% on the Postgres run.
