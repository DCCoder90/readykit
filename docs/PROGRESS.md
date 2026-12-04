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

## Phase 4 — Kits + usage ✅

Checklist (PLAN.md › Phases 4, Rules › Kits / Use / Shopping list, Screens 4, 6, 8):

| Requirement                                                                                | Where                                                                       | Tested by                                                                                                                 |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Kit templates with lines (label, required qty, match tag/category/name)                    | `services/templates.ts`, `services/match.ts`, `routes/c/[cid]/templates/**` | `unit/match.test.ts`; `integration/kits.test.ts` › templates…; e2e `kits.e2e.ts`                                          |
| Kit status = worst of expired > incomplete > due > ok                                      | `services/kits.ts` `kitStatus`                                              | `kits.test.ts` › kit status = worst of… (fixtures: go bag with an expired bar → expired; missing flashlight → incomplete) |
| Only non-expired matching contents count; nested kits; retired/trashed ignored             | `services/kits.ts`                                                          | `kits.test.ts` › counts nested kit contents…                                                                              |
| Resolving clears it (dispose of the expired batch → status recovers)                       | `services/usage.ts` + `kits.ts`                                             | `kits.test.ts` (Use with expired_disposed)                                                                                |
| Kit page: ✓/✗ checklist, status badge, expired contents, due points                        | `routes/c/[cid]/items/[id]/+page.svelte`                                    | e2e › kit with a template…                                                                                                |
| Dashboard "kits needing attention"                                                         | `services/dashboard.ts` `kits`                                              | `kits.test.ts` › lists kits needing attention; e2e                                                                        |
| Use: explicit batch choice, no preselection; rejected without a batch (API + UI)           | `services/usage.ts` `useItem`, `items/[id]/use`                             | `usage.test.ts` › batched items require…; e2e › Use on a batched item requires choosing a batch                           |
| Usage row + history entry; stock hook (due recompute + shopping sync)                      | `services/usage.ts`, `services/hooks.ts`                                    | `usage.test.ts`                                                                                                           |
| Rotate soon → Use with reason rotation + optional "add replacement"                        | dashboard link `use?reason=rotation`                                        | e2e (same test)                                                                                                           |
| Shopping list: auto rows below min / restock flag, auto-dismissed on recovery; manual rows | `services/shopping.ts`, `routes/c/[cid]/shopping`                           | `shopping.test.ts`; e2e › Use on a simple item, and the manual shopping list                                              |
| Templates in trash (restore/purge)                                                         | `services/trash.ts`                                                         | `kits.test.ts` › a trashed template stops counting…                                                                       |
| Roles (viewers read, cannot change)                                                        | `assertWrite` in all new services; Use page 403                             | each new integration file has a viewer case                                                                               |

Deviations: none from the plan. New decisions D-38…D-43.

Test counts (phase 4): unit 35 · int-sqlite 103 · int-postgres 103 · e2e 19 × 2 DBs (incl. setup).

Gate: `npm run check` 0 errors/0 warnings; `npm run lint` clean (Prettier, ESLint, i18n check); vitest
both DBs green; Playwright both DBs green.

Coverage (lines): services 94.5% on the SQLite run and 94.5% on the Postgres run.

Self-review notes: concurrent Uses of the same item could over-draw on Postgres (two transactions both
passing the stock check). Fixed: `usage.ts` takes `FOR UPDATE` row locks on Postgres (SQLite already
serializes writers); test › concurrent uses never draw more than the stock — verified to fail on
Postgres with the lock removed. Kit status is computed on read (`kits.ts`), one query set per kit;
fine at household scale.

Test counts updated after that fix: int-sqlite 104 · int-postgres 104.

## Phase 5 — Groups ✅

Checklist (PLAN.md › Phases 5, Rules › Groups / Location rollups, Screens 1, 2, 7):

| Requirement                                                                             | Where                                                                 | Tested by                                                                              |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Group total = Σ member amount converted to `display_unit`, shown in the viewer's system | `services/groups.ts` `groupTotals`, `units.ts`                        | `integration/groups.test.ts` › manual group: totals across units…; e2e `groups.e2e.ts` |
| Different dimension / no size listed separately, never mis-added                        | `groups.ts` (`excluded`)                                              | `groups.test.ts` › members with another dimension or no size…; e2e                     |
| Target → progress; daily need → days of supply                                          | `groups.ts`, `GroupTile.svelte`, `groups/[gid]`                       | `groups.test.ts`; e2e (49% of 40 L, 4.8 days)                                          |
| Manual and rule membership                                                              | `groups.ts` `addGroupMember`/`removeGroupMember`, rule via `match.ts` | `groups.test.ts` › rule groups…; e2e › rule groups follow the rule                     |
| Groups stay separate (no roll-up into each other)                                       | by construction (D-47)                                                | —                                                                                      |
| Unit conversion                                                                         | `units.ts` `fromBase`, `countableAmount`, `sumByUnit`                 | `unit/units.test.ts` › totals by unit                                                  |
| Location page subtree totals by unit                                                    | `groups.ts` `locationTotals`, `locations/[id]`                        | `groups.test.ts` › location rollups; e2e (19.57 L / 4 ea; 5.17 gal imperial)           |
| Dashboard pinned group tiles                                                            | `services/dashboard.ts` `groups`, `+page.svelte`                      | `groups.test.ts` › pinned groups appear on the dashboard; e2e                          |
| Groups in trash (restore/purge)                                                         | `services/trash.ts`                                                   | `groups.test.ts` › trash: restore and purge                                            |
| Roles                                                                                   | `assertWrite` in all group writes                                     | `groups.test.ts` › … viewers read only                                                 |

Deviations: none from the plan; D-47 records that group-of-groups roll-up is not built (no data-model field).
New decisions D-44…D-49.

Test counts (phase 5): unit 38 · int-sqlite 112 · int-postgres 112 · e2e 21 × 2 DBs (incl. setup).

Gate: check 0/0; lint clean; vitest both DBs green; Playwright both DBs green. (Docker Desktop restarted
itself once during the run — engine returned HTTP 500 — and the gate was re-run after it came back.)

Coverage (lines): services 95.1% (SQLite run), 95.3% (Postgres run).

Self-review: `groups.ts` computes totals on read (one query set per group; household scale).
`removeGroupMember` on a non-member → `not_found`. Rule groups validate tag/category ids on save
(`validate()`); a later-trashed tag keeps matching by id until purged, same as kit templates.

## Phase 6 — PWA offline ✅

Checklist (PLAN.md › Phases 6, Offline (PWA), Verification "kill the server…"):

| Requirement                                                                                                            | Where                                                                       | Tested by                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Service worker caches the app shell                                                                                    | `src/service-worker/index.ts` (immutable + static + prerendered `/offline`) | e2e `offline.e2e.ts` › the installed app keeps browsing… (server process killed)                     |
| IndexedDB read-only snapshot of the user's collections (locations, items, batches, kits, points/due, groups, shopping) | `services/snapshot.ts`, `GET /api/snapshot`, `src/lib/offline/client.ts`    | `integration/snapshot.test.ts` (both DBs); e2e                                                       |
| Refreshed on load / reconnect; snapshot age shown                                                                      | `routes/+layout.svelte` `sync()`, offline banner "Data as of …"             | e2e (`data-snapshot`, `snapshot-age`)                                                                |
| Offline attachments (`available_offline`) cached as files + storage indicator                                          | `client.ts` `syncFiles`, worker `offlineFile`, `OfflineStatus.svelte`       | e2e (offline file 200, online-only file 503, "1 offline files")                                      |
| Offline UI: browse, client-side search, kits/checklists                                                                | `routes/offline/+page.svelte`, `src/lib/offline/model.ts`                   | `unit/offline-model.test.ts`; e2e (item, kit ✓/✗, inspection checklist, location, search, start URL) |
| Every edit control disabled + "offline — read only" banner; no queued edits                                            | `+layout.svelte` `setEditsDisabled`, submit guard                           | e2e › while the browser is offline, edit controls are disabled…                                      |
| Client-side navigation when the server dies falls back to the offline view                                             | SvelteKit native fallback → worker redirect                                 | e2e (tap "Items" after the kill)                                                                     |
| Sign-out removes the offline copy                                                                                      | `+layout.svelte` → `clearOffline()`                                         | e2e › signing out removes the offline copy                                                           |
| Install docs + iOS eviction note                                                                                       | `OfflineStatus.svelte` hint; README (written with the final docs)           | —                                                                                                    |
| Manifest + icons                                                                                                       | `static/manifest.webmanifest`, `static/icons/*`, `scripts/make-icons.js`    | build output                                                                                         |

Deviations: none from the plan. New decisions D-50…D-62 (D-58…D-62 from the code review).

Test counts (phase 6): unit 44 · int-sqlite 118 · int-postgres 118 · e2e 24 × 2 DBs (incl. setup).

Gate: check 0/0 (incl. `tsc` for the service worker); lint clean; vitest both DBs green; Playwright both
DBs green.

Coverage (lines): services 95.5% (SQLite run), 95.6% (Postgres run).

Code review (`/code-review` medium, on all changes since phase 3: phases 4–6) — 10 findings:

| Finding                                                                                                                | Outcome                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Template editor: a select with no matching option drops out of the form and shifts later lines' tags/categories        | fixed: per-line field names (`template-form.ts`), removed tag/category shown as an option; `unit/forms.test.ts`  |
| `sync()` could stay "running" forever if the dynamic import failed (no try/finally) → no refresh, no clear on sign-out | fixed (`+layout.svelte` try/finally)                                                                             |
| Dismissed/bought auto shopping rows reappeared on the next stock hook                                                  | fixed (D-58); `shopping.test.ts` › a bought or dismissed auto row stays closed…; e2e use.e2e (edit after Bought) |
| Trashed tags/categories still matched in kits/rule groups, then stopped after purge; inconsistent with validation      | fixed (D-60, shared `matchables()`); tests in `kits.test.ts` and `groups.test.ts`                                |
| "Add replacement" duplicated an auto row for the same item                                                             | fixed (D-59); `usage.test.ts` › "add replacement" does not duplicate…; e2e updated                               |
| Retired/trashed manual group members invisible and re-offered as candidates                                            | fixed (D-61); `groups.test.ts` asserts the "inactive" listing and removal                                        |
| One failed offline file download aborted the rest; a redirect (login page) could be cached as a file                   | fixed (`client.ts` per-file try/catch, `!r.redirected`)                                                          |
| Snapshot rebuilt on every client-side navigation                                                                       | fixed (D-62 throttle)                                                                                            |
| Snapshot included offline files of trashed owners                                                                      | fixed (`snapshot.ts` live-owner filter); `snapshot.test.ts`                                                      |
| Manual shopping row could link a trashed item                                                                          | fixed (`shopping.ts`); `shopping.test.ts` › manual rows cannot link a trashed item                               |

Self-review: the worker only handles same-origin GETs; it never caches pages or `/api/*`. The snapshot
endpoint requires a session and is `no-store, private`. `hooks.server.ts` returns early while
`building`, so prerendering `/offline` opens no database (verified: `npm run build` creates no data dir).

## Phase 7 — Backup / restore ✅

Checklist (PLAN.md › Backup / restore; Verification "Backup → restore across SQLite ↔ Postgres"):

| Requirement                                                              | Where                                             | Tested by                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------ | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admin "Backup" downloads one `.readykit.tar.gz`                          | `routes/admin/backup/+server.ts`, admin page      | e2e `backup.e2e.ts` (download, file name)                                                                                                                                                                                                           |
| manifest.json (app version, schema version, created_at, collections)     | `services/backup.ts` `writeBackup`                | `integration/backup.test.ts` › the archive holds a manifest…                                                                                                                                                                                        |
| Every table as JSON (DB-agnostic)                                        | `BACKUP_TABLES`, `tables/<t>.json`                | same                                                                                                                                                                                                                                                |
| All attachment files                                                     | `files/<storage key>` incl. thumbnails            | same; round trip compares bytes                                                                                                                                                                                                                     |
| Import validates manifest/schema version, migrates older backups forward | `loadStaged`, `upgradeTables` / `BACKUP_UPGRADES` | 14 validation cases + upgrade-chain test                                                                                                                                                                                                            |
| Summary shown before applying                                            | `/admin/restore?token=…`                          | e2e (summary lists collection, counts)                                                                                                                                                                                                              |
| Restore into an empty instance                                           | `applyBackup` (`instanceIsEmpty`)                 | integration both engines; e2e                                                                                                                                                                                                                       |
| Replace everything after a typed confirmation                            | `REPLACE_PHRASE`                                  | integration (missing → `instance_not_empty`, wrong → `confirmation_mismatch`, right → replaced and old files removed); e2e (button disabled until `REPLACE` typed)                                                                                  |
| Backup → restore → compare on both DBs, across engines                   |                                                   | integration: SQLite→SQLite, SQLite→Postgres→SQLite (int-sqlite run); Postgres→Postgres, Postgres→SQLite→Postgres (int-postgres run); e2e: UI backup on one engine restored into a fresh server on the other, then sign-in with the backup's account |
| Only the instance admin                                                  | routes check `is_instance_admin`                  | e2e › only the instance admin can download or restore backups                                                                                                                                                                                       |

Also in this phase:

- Per-route request size limits (D-68): attachments over 512 KB were refused by adapter-node's default
  `BODY_SIZE_LIMIT` in the production build. This was a real bug from phase 2, found while sizing the
  restore upload. Tests: `unit/body-limit.test.ts`; e2e › files over 512 KB upload; oversized form
  posts are refused. I confirmed the e2e fails with `BODY_SIZE_LIMIT=512K` forced.
- **Login bug fixed.** The login form blanked the typed email on submit: when `busy` flipped, the
  re-render re-applied `value={form?.email ?? ''}`. So signing in with a password through the UI
  never worked. Earlier e2e tests only signed up, never signed in, and "wrong password is
  rejected" passed for the wrong reason. The login and register forms now use `defaultValue`. That
  test now also signs in with the right password, and it fails without the fix. Unexpected sign-in
  errors (anything that is not an `APIError`) are now logged.
- The e2e private-server helper moved to `tests/e2e/server.ts`. It starts the throwaway services
  itself, because the sqlite e2e run now also needs Postgres.

Deviations: none from the plan. Decisions D-63…D-70.

Test counts (phase 7): unit 50 · int-sqlite 139 · int-postgres 139 · e2e 27 × 2 DBs (incl. setup).

Gate: check 0/0; lint clean; vitest both DBs green; Playwright both DBs green.

Coverage (lines): services 96.1% (SQLite run), 96.2% (Postgres run).

Self-review:

- `backup.ts:151`: the export reads every table in one `repeatable read` transaction on Postgres
  (SQLite: one transaction), so rows and file keys are consistent.
- `backup.ts:253`: only regular files named `manifest.json`, `tables/<known>.json` or
  `files/<valid storage key>` are accepted. `assertKey` blocks `..`, absolute paths and odd
  characters, so nothing can be written outside the staging directory.
- `backup.ts:270`: the unpacked size is capped (decompression bomb test).
- `backup.ts:398-450`: the confirmation is checked before anything changes. Files are put first,
  then one transaction deletes and inserts (parents before children, `backup.ts:434`), so a
  failure leaves the old data. Old files are removed only after the commit.
- `hooks.server.ts:56`: the body limit applies to every non-GET request before any route reads
  the body.
- The staging token is 32 random hex characters, checked by regex before it is used in a path
  (`restore-staging.ts`).
- Known limitation: the backup upload needs JavaScript (D-70).
