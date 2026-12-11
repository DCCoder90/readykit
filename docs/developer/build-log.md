# Build progress

Working memory for the v0.1–v0.3 build (plan phases 1–8). When resuming, read
[the design plan](design-plan.md), this file and [decisions](decisions.md) first.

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

## Phase 8 — Integrations + OIDC (v0.2, v0.3) ✅

Checklist (PLAN.md › Reminders & integrations, Barcodes, Auth, Settings; phase 8 = "reminders
(iCal, webhook, ntfy, Apprise), barcode + Open Food Facts, QR labels, REST API + tokens, OIDC"):

| Requirement                                                              | Where                                                                  | Tested by                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| REST API `/api/v1` with per-collection tokens, read / write scopes       | `routes/api/v1/**`, `server/api.ts`, `services/tokens.ts`              | `integration/tokens.test.ts` (12+), e2e `integrations.e2e.ts` › API tokens (read 403 on write, 201 with write, 400 JSON errors, 401 + Bearer challenge, session cookie refused, revocation)                                                                                                            |
| Tokens hashed, shown once, never above the role, die with the membership | `tokens.ts:14`, `:141`, `:147`; `collections.ts` `removeMember`        | tokens test (viewer cannot create write; removed member's token 401; hash only in DB)                                                                                                                                                                                                                  |
| OpenAPI document matches the routes                                      | `server/openapi.ts`                                                    | `unit/openapi.test.ts` walks `routes/api/v1` and compares paths, methods, params, `$ref`s                                                                                                                                                                                                              |
| iCal feed                                                                | `notify/ical.ts`, `routes/ical/[file]`                                 | `integration/ical.test.ts`: parsed back with ical.js (events, dates, escaping, 75-octet folding); e2e calendar link, replace, turn off (old link 404)                                                                                                                                                  |
| Webhook / ntfy / Apprise                                                 | `notify/senders.ts`, `services/notifiers.ts`, collection settings      | `integration/notify.test.ts` against local HTTP stubs: payloads, HMAC signature, ntfy topic/auth, Apprise tag, HTTP errors, unreachable, scheduled run once a day, error isolation, masking; e2e webhook test send + failure                                                                           |
| Daily digest                                                             | `notify/digest.ts`, `runDueDigests`, `scheduler.ts`                    | notify test (sections, lead days, empty digests not sent, claim-once, no retry same day)                                                                                                                                                                                                               |
| Barcodes on items; camera / photo scan; match opens the item             | `services/barcodes.ts`, `routes/c/[cid]/scan`, `BarcodeScanner.svelte` | `integration/barcodes.test.ts`; e2e `scan.e2e.ts` (typed code → item; unknown → create with code / attach; QR **photo decoded in the browser with the bundled WASM, no non-local requests**)                                                                                                           |
| Open Food Facts lookup, per-instance setting                             | `services/openfoodfacts.ts`, scan page, admin toggle                   | barcodes test against a local stub (mapping, only the code sent, UA, failures → null, non-product codes never sent); e2e: **off by default → no lookup**; `sso.e2e.ts` turns it on → stub hit once, form pre-filled                                                                                    |
| QR label sheet PDF                                                       | `server/labels.ts`, `routes/c/[cid]/labels(.pdf)`                      | `integration/labels.test.ts` (layout, pages, tree paths, **QR decodes to the label URL**, WinAnsi fallback); e2e PDF served, non-member 404                                                                                                                                                            |
| OIDC (any provider): required claim, auto-register, disable local login  | `auth/oidc.ts`, `auth/auth.ts`, `routes/sso/start`, `routes/sso/link`  | `integration/oidc.test.ts` against **oauth2-mock-server** (discovery, JWKS, nonce, PKCE): new user + first admin, claim gate on every sign-in, auto-register vs closed registration, no implicit linking + explicit link, tampered callback, local endpoints 404; e2e `sso.e2e.ts` through the real UI |
| Admin: OIDC status, storage status, Open Food Facts toggle               | `routes/admin`                                                         | e2e `sso.e2e.ts` (status card, redirect URI, toggle)                                                                                                                                                                                                                                                   |
| README for public release                                                | `README.md`                                                            | every env var in `config.ts` is in the README (checked by hand); disclaimer, PWA install with the iOS note, backup/restore, webhook payload, API                                                                                                                                                       |

Also in this phase:

- `LOG_LEVEL` was parsed but never used; it is now applied (`server/log.ts`, `unit/log.test.ts`).
- Version 0.3.0 (D-87).
- Bugs found by the new tests and fixed: a sign-up allowance that never matched Better Auth's
  `/callback/:id` path; SvelteKit refusing `redirect()` to the provider's origin; a stray control
  character in a regex written through a heredoc.

/code-review (medium) on the phase 7–8 working tree: 10 findings. Fixed: first-admin bootstrap with
SSO (D-88), `APP_URL` required with OIDC (D-88), API restock clearing the flag when omitted (D-89),
digest links with no `APP_URL` (warning + consistent test link, D-75), one notifier's unexpected
error stopping the others (D-75), camera stream left on after leaving the page, barcode codes on
trashed items (D-78), credentials in notifier URLs (D-74), numeric keypad for alphanumeric codes.
Not changed: "tokens survive member removal" — `removeMember` already revokes them (covered by the
tokens test), and readykit has no collection deletion. Gate rerun after the fixes.

Deviations: the label sheet is under **More › QR labels** rather than Settings (D-79); the iCal
feed is per person per collection (D-73). Decisions D-71…D-89.

Test counts (phase 8): unit 56 · int-sqlite 185 · int-postgres 185 · e2e 34 × 2 DBs (incl. setup).

Gate: check 0/0; lint clean; vitest both DBs green; build; Playwright both DBs green.

Coverage (lines): services 96.4% (SQLite run), 96.5% (Postgres run); notify 99.1% both.

Self-review:

- `api.ts:11`: only `Authorization: Bearer`; cookies are never read on `/api/v1`, so no CSRF surface.
- `tokens.ts:141`: tokens are shape-checked before hashing and lookup; `:147` recomputes access
  from the current membership on every request.
- `oidc.ts:64-68`: ID-token verification is required and PKCE is on; `auth.ts:70`
  `validateUserInfo` gates create, link and every sign-in; `auth.ts:45` removes the password
  endpoints when local login is off.
- `senders.ts:45-46`: no redirects, 10 s timeout; webhook bodies are HMAC-signed (`senders.ts:5`).
- `notifiers.ts:277`: the conditional claim makes the daily digest single-send across replicas.
- `openfoodfacts.ts:57`: only 8–14 digit product codes leave the server, and only when the admin
  setting is on (`scan/+page.server.ts:26`).
- `BarcodeScanner.svelte:34`: the WASM is a bundled asset, never the library's CDN default.
- `routes/ical/[file]/+server.ts:10,17`: every token problem is the same 404.
- Known gaps: the live-camera path is not covered by e2e (headless Chromium has no camera; the
  photo path uses the same decoder); barcode uniqueness is not enforced by a unique index (D-78).

## Release check (after phase 8) ✅

- Final gate, both databases: check 0/0 · lint clean · unit 56 · int-sqlite 185 · int-postgres 185 ·
  build · e2e 35 + 35. Coverage (lines): services 96.4% / 96.5%, notify 99.1% / 99.1% (SQLite /
  Postgres runs).
- Docker image `readykit:0.3.0` built for **linux/amd64**. arm64 was **not** built: there is no
  QEMU/binfmt emulation on this machine (buildx lists amd64 platforms only). The Dockerfile is
  designed to cross-build without emulation, but that is untested here.
- Container run exactly as the README's quick start (`docker run -p 3000:3000 -v <volume>:/data`,
  no other configuration): healthy, runs as `node`, creates the SQLite database, auth secret and
  files directory in the volume.
- Smoke test `tests/smoke/container.smoke.ts` (`playwright.smoke.config.ts`, `SMOKE_URL`) against
  that container: register (first account = admin), collection, location, batched item with two
  batches, Use from a chosen batch, kit from a template (Incomplete → OK), inspection point and
  inspection, group total (12 L), backup download, a change after the backup, restore with
  `REPLACE`, sign in again, and checks that the backup's state came back (quantity, usage, kit
  status, group total, inspection) and the later change is gone. **Passed.** After a container
  restart the data was still there and the restore staging directory was empty.
- **Bug found by the smoke test and fixed (D-90):** with no `APP_URL`, every form post was refused
  as cross-site, so a zero-config container could not even register. Regression test
  `tests/e2e/zero-config.e2e.ts` (both databases; shown to fail without the fix). It also checks
  that a cross-site form post is still refused.

## Phase 9 — UI overhaul (desktop-first shell, metrics, palette, customization)

Plan: `~/.claude/plans/hazy-popping-pinwheel-…md` (8 sub-phases; each passes the gate on its own).

### 9.1 — Design tokens, theming and the prefs foundation ✅

| Requirement                                                                        | Where                                                                          | Tested by                                                                                                          |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `users.prefs` JSON column (additive migration), schema type, backup upgrader       | `db/migrations/0002_user_prefs.ts`, `schema.ts`, `backup.ts` `BACKUP_UPGRADES` | `integration/migrations.test.ts` (column, default); `backup.test.ts` › a 0001_init backup restores on both engines |
| Shared prefs model: zod schema, defaults, tolerant parse, presets, contrast, attrs | `src/lib/prefs.ts`                                                             | `unit/prefs.test.ts` (broken input, strict hex, merge, WCAG contrast, preset readability)                          |
| `getPrefs` / `updatePrefs` (validate, merge, write)                                | `services/prefs.ts`                                                            | `integration/prefs.test.ts` (both DBs)                                                                             |
| Server-rendered theme, density, accent (no flash); defaults without a user         | `app.html`, `hooks.server.ts`, `web.ts` `SessionUser.prefs`                    | e2e `appearance.e2e.ts` (SSR HTML has `data-theme="dark"`; login and `/offline` get defaults)                      |
| Token rewrite: `light-dark()`, `[data-theme]`, accent vars, compact ≥768px, charts | `src/app.css`                                                                  | e2e (dark background after reload); `npm run check`                                                                |
| CSS debt: one `.tiles`, `.ok` defined, `.page.wide`                                | `src/app.css`                                                                  | by hand                                                                                                            |
| Appearance page (theme, accent swatches + colour picker, density; `?/save`)        | `routes/settings/appearance`, links on `/settings` and `/c/[cid]/more`         | e2e `appearance.e2e.ts` (preset and custom accent, live update, reload)                                            |
| Offline page applies the prefs mirrored to `localStorage`                          | `routes/+layout.svelte`, `routes/offline/+page.svelte`                         | e2e `appearance.e2e.ts` (`/offline` is dark)                                                                       |

Decisions D-91, D-92.

### 9.2 — App shell, sidebar navigation and nav prefs ✅

| Requirement                                                                               | Where                                                                               | Tested by                                                                          |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Inline SVG icons (Lucide shapes, ISC notice), `aria-hidden`                               | `src/lib/icons.ts`, `components/Icon.svelte`                                        | `unit/nav.test.ts` (every nav icon exists); e2e (rendered everywhere)              |
| Nav registry and prefs logic (visibility, order, pin, hide, move, current page, landing)  | `src/lib/nav.ts`                                                                    | `unit/nav.test.ts`                                                                 |
| Desktop shell: sidebar (≥768px), top bar with quick find, Scan, New item, theme toggle    | `components/AppShell.svelte`, `Sidebar.svelte`, `TopBar.svelte`                     | e2e `desktop/shell.e2e.ts` (both DBs, 1440×900)                                    |
| Phone shell unchanged: bottom nav with the same five labels (+ icons), sidebar hidden     | `components/BottomNav.svelte`, `app.css`                                            | e2e `shell.e2e.ts` and the full mobile suite                                       |
| Shared shell data; `/settings` and `/admin` get the shell (last collection opened)        | `src/lib/server/shell.ts`, `routes/{settings,admin}/+layout.*`, `c/[cid]/+layout.*` | e2e (settings in the sidebar keeps the collection)                                 |
| `/more` generated from the registry (hidden pages stay listed); new Inspections page      | `c/[cid]/more`, `c/[cid]/inspections`                                               | e2e `shell.e2e.ts`, `desktop/shell.e2e.ts`                                         |
| Nav prefs on Appearance (pin / hide checkboxes, up/down, start page); theme toggle action | `settings/appearance` `?/nav`, `?/theme`                                            | e2e `desktop/shell.e2e.ts` (hide, pin, reorder, landing redirect, toggle persists) |
| Landing redirect from `/` (default: the dashboard)                                        | `routes/+page.server.ts`                                                            | e2e `desktop/shell.e2e.ts`                                                         |
| Desktop Playwright projects per DB; `integrations.e2e.ts` label made exact                | `playwright.config.ts`                                                              | `npm run gate`                                                                     |

Notes: the desktop projects select `tests/e2e/desktop/` with a regex, because the glob `**/desktop/**`
also matched this checkout's `C:\Users\…\Desktop\` path and silently dropped every mobile test. The
top bar's quick-find link (`aria-label` "Quick find", `data-palette-trigger`) leads to the items list
until the command palette (9.6) takes it over. Decisions D-93, D-94.

### 9.3 — Collection metrics service and `/api/v1/stats` ✅

| Requirement                                                                                    | Where                                          | Tested by                                                                                |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `datedBatches()` extracted; dashboard unchanged                                                | `services/dashboard.ts`                        | existing dashboard/kit/usage integration tests                                           |
| `collectionStats(svc, access, {days, horizonDays, include})`: only requested sections computed | `services/metrics.ts`                          | `integration/metrics.test.ts` (both DBs, `ctx.clock`)                                    |
| Counts (attention counts from `dashboard()`), kits by status, readiness for all groups         | `services/metrics.ts`                          | `integration/metrics.test.ts` (counts equal the dashboard lists)                         |
| Expiries (expired + weekly over the horizon), usage (daily 30 / weekly 90, 365; by reason)     | `services/metrics.ts`                          | `integration/metrics.test.ts` (time-zone edge: 03:00 UTC is the previous day in Chicago) |
| Inspections by result, activity (items added, batches acquired per week)                       | `services/metrics.ts`                          | `integration/metrics.test.ts`                                                            |
| Pure `bucketDates()` / `weekStart()`: Monday weeks, zero-filled, inclusive edges               | `services/metrics.ts`                          | `unit/metrics.test.ts`                                                                   |
| `GET /api/v1/stats` (`days` ∈ 30/90/365, `horizon` 1–365, `include`), OpenAPI path + `Stats`   | `routes/api/v1/stats/+server.ts`, `openapi.ts` | `integration/metrics.test.ts` (token, 400s, 401); `unit/openapi.test.ts`                 |

Notes: all queries are portable Kysely; timestamps are converted to dates in the collection's time
zone in JS. Spend/cost is not included (D-95). Decision D-95.

### 9.4 — Dashboard redesign with charts and customizable widgets ✅

| Requirement                                                                                 | Where                                                                    | Tested by                                                                                   |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Widget registry, `resolveWidgets` (drops unknown, appends new), move, stats sections needed | `src/lib/dashboard/widgets.ts`                                           | `unit/widgets.test.ts`                                                                      |
| Charts: `BarChart`, `Donut`, `HBars`, `Sparkline` (inline SVG, CSS tokens, data table)      | `src/lib/components/charts/`, chart styles and status fills in `app.css` | `unit/widgets.test.ts` (scales, paths); e2e `desktop/dashboard.e2e.ts`                      |
| Load: `dashboard()` + `collectionStats` limited to visible widgets; `?days=30/90/365`       | `routes/c/[cid]/+page.server.ts`                                         | e2e `desktop/dashboard.e2e.ts` (period link changes the usage chart and tile)               |
| Page: `.page.wide`, KPI tiles, chart grid (container query), lists; inline search removed   | `routes/c/[cid]/+page.svelte`                                            | e2e `desktop/dashboard.e2e.ts`; mobile suite (`dash-*`, `all-clear`, rotate link) unchanged |
| Customize `<dialog>`: Show checkboxes, up/down, Apply (`?/layout`, `use:enhance`)           | `routes/c/[cid]/+page.svelte`, `+page.server.ts` `layout` action         | e2e `desktop/dashboard.e2e.ts` (hide and reorder persist after reload)                      |

Widgets: `kpis`, `attention` (overdue, due soon, kits needing attention), `readiness`,
`expiry_chart`, `kit_donut`, `usage_chart`, `groups`, `expiring`, `rotate`, `restock`, `first_test`.
KPI tiles link to the items list, the shopping list, or in-page anchors (`#sec-overdue`,
`#sec-due-soon`, `#sec-expiring`, `#sec-restock`, `#w-usage_chart`); 9.5 replaces the anchors with
attention filters on the items list. Decision D-96.

### 9.5 — Items table with sort, attention filters and CSV export ✅

| Requirement                                                                                                                                                   | Where                                                                | Tested by                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Canonical items query: `parseItemQuery` / `toQueryString` (fixed order, defaults dropped)                                                                     | `src/lib/server/item-filters.ts`                                     | `unit/item-filters.test.ts` (order-independent, junk dropped, round trip, header/chip links) |
| `listItems` `sort` (name/updated/location in SQL, quantity/due/expiry in JS, empty last)                                                                      | `services/items.ts`                                                  | `integration/item-list.test.ts` (both DBs)                                                   |
| `listItems` `attention` (overdue, due_soon, expiring, expired, restock) by the dashboard's rules                                                              | `services/dashboard.ts` `attentionItemIds`, `items.ts`               | `integration/item-list.test.ts` (matches `dashboard()`; retired items excluded; with search) |
| `itemDueExpiry()` (next due, earliest expiry) and location paths for the table                                                                                | `services/items.ts`, `locations.ts` `locationPaths`, `item-table.ts` | `integration/item-list.test.ts`                                                              |
| Items page: toolbar, removable filter chips, one `table.datatable`, sortable header links + `aria-sort`, cards below 768px (CSS only), "first 500 shown" note | `routes/c/[cid]/items/+page.*`, `app.css`                            | e2e `desktop/items.e2e.ts`; mobile suite (name links unchanged)                              |
| CSV writer: RFC 4180 quoting, CRLF, BOM, formula-injection guard, numbers raw, safe filename                                                                  | `src/lib/server/csv.ts`                                              | `unit/csv.test.ts`                                                                           |
| `GET /c/[cid]/items/export.csv`: session auth, same query, location path, snake_case headers, `no-store`                                                      | `routes/c/[cid]/items/export.csv/+server.ts`                         | e2e `desktop/items.e2e.ts` (download, `'=cmd` escaped, 303 without a session)                |
| Dashboard KPI tiles (overdue, due soon, expiring, restock) link to `/items?attention=…`                                                                       | `routes/c/[cid]/+page.svelte`                                        | e2e `desktop/items.e2e.ts`                                                                   |

Query parameters (canonical order): `q`, `location`, `category`, `tag`, `status`, `kits=1`,
`attention`, `sort`, `dir` (only when not the key's default: `updated` defaults to `desc`, the rest
to `asc`). The location filter always includes sub-locations. `/api/v1/items` is unchanged.
Decisions D-97, D-98.

### 9.6 — Ctrl+K command palette ✅

| Requirement                                                                                                                                                                                                                                                                    | Where                                                                  | Tested by                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `quickSearch(svc, access, q, limit)`: items/kits via `searchItemIds` (with location, kit flag), exact barcode first; locations, templates, groups, categories, tags matched by name in JS                                                                                      | `services/palette.ts`                                                  | `integration/palette.test.ts` (both DBs: barcode first, accents, AND/prefix, ranking, trash, cap, viewer, collection isolation)           |
| Shared normalisation (`normalizeText`, `queryTokens`, `matchesTokens`) usable in the browser                                                                                                                                                                                   | `src/lib/text.ts` (re-exported by `server/search/index.ts`)            | `integration/search.test.ts`, `unit/palette.test.ts`                                                                                      |
| Adding or removing a barcode reindexes the item (codes added after creation were not searchable)                                                                                                                                                                               | `services/barcodes.ts`                                                 | `integration/palette.test.ts`                                                                                                             |
| `GET /c/[cid]/search.json?q=`: session auth, `q` cut to 200 characters, `no-store`                                                                                                                                                                                             | `routes/c/[cid]/search.json/+server.ts`                                | e2e `desktop/palette.e2e.ts`, `palette.e2e.ts`                                                                                            |
| Palette model: actions and page jumps from `NAV_ITEMS` (role-aware), command filter, match highlighting                                                                                                                                                                        | `src/lib/palette.ts`                                                   | `unit/palette.test.ts`                                                                                                                    |
| `CommandPalette.svelte` in AppShell: `<dialog>` + `showModal`, combobox/listbox with `aria-activedescendant`, grouped options, `aria-live` count, ↑↓ Home End Enter, Ctrl+Enter, 150 ms debounce + `AbortController`, offline note linking `/offline`, focus restored on close | `components/CommandPalette.svelte`, `AppShell.svelte`, `TopBar.svelte` | e2e `desktop/palette.e2e.ts` (Ctrl+K, barcode, Enter opens the item, Ctrl+Enter, arrows/Home/End wrap, Esc returns focus, `/`, page jump) |
| Opens from Ctrl/Cmd+K, `/` (outside fields), the desktop "Quick find" link and the phone header search icon (`data-palette-trigger`; plain links without JS)                                                                                                                   | `CommandPalette.svelte` (capture-phase click handler)                  | e2e `palette.e2e.ts` (Pixel 7), `desktop/palette.e2e.ts`                                                                                  |
| README keyboard shortcuts                                                                                                                                                                                                                                                      | `README.md`                                                            | by hand                                                                                                                                   |

Notes: the palette's content is rendered only while it is open, so its labels and options never
collide with other tests' locators. Option groups: Items (kits marked "Kit", barcode matches
marked), Locations, Templates, Groups, Categories, Tags, then Actions and Pages. Category and tag
results open the items list filtered by them. Decision D-99.

### 9.7 — Saved views ✅

| Requirement                                                                                                    | Where                                                                           | Tested by                                                                                                    |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Migration `0003_saved_views` (id, collection, user on delete cascade, name, query, position, stamps; index)    | `db/migrations/0003_saved_views.ts`, `schema.ts`, `migrations/index.ts`         | `integration/migrations.test.ts` (both DBs)                                                                  |
| Backups: `saved_views` backed up; `TABLE_SINCE` lets older manifests omit newer tables; upgrader for 0003      | `services/backup.ts`                                                            | `integration/backup.test.ts` (0001 and 0002 backups restore into SQLite and Postgres; 0003 without it fails) |
| Service: list, create, change title, delete, move; read access is enough; ≤ 50; titles 1–60; canonical query   | `services/views.ts`                                                             | `integration/views.test.ts` (both DBs: CRUD, order, limit, isolation, member removal, user cascade)          |
| Items page "Save view" dialog ("View title"), rendered only while open; lands on the canonical URL             | `routes/c/[cid]/items/+page.*` (`saveView` action)                              | e2e `desktop/views.e2e.ts`                                                                                   |
| Sidebar "Views" group with `aria-current` when the current list's canonical query matches                      | `shell.ts` (`views`), `AppShell.svelte`, `Sidebar.svelte`                       | e2e `desktop/views.e2e.ts`                                                                                   |
| Change title, reorder and delete on `/settings/appearance`; views as start pages (`view:<id>`, else dashboard) | `routes/settings/appearance/+page.*` (`views` action), `routes/+page.server.ts` | e2e `desktop/views.e2e.ts`                                                                                   |
| Palette "Views" group before Actions                                                                           | `src/lib/palette.ts` `viewCommands`, `CommandPalette.svelte`                    | `unit/palette.test.ts`, e2e `desktop/views.e2e.ts`                                                           |

Notes: views are per person and per collection; removing a member deletes their views of that
collection. The palette now treats the dialog as closed as soon as the browser closes it (its
`close` event arrives a task later), which fixes an intermittent failure of `/` right after Esc.
Decisions D-100, D-101.

### 9.8 — Offline alignment, docs, v0.4.0 ✅

| Requirement                                                                                                     | Where                                     | Tested by                                                             |
| --------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------- |
| Offline page: one `<nav aria-label="Main">` with icons, a sidebar from 768px and a bottom bar below; same links | `routes/offline/+page.svelte`             | e2e `offline.e2e.ts` (nav link, Locations link, `offline-*` test ids) |
| Offline page applies the mirrored prefs (theme, accent, density)                                                | `routes/offline/+page.svelte` (`onMount`) | e2e `appearance.e2e.ts` (`/offline` is dark)                          |
| Guard: no shell or palette string contains a word the e2e locators look for (listed exceptions)                 | `tests/unit/shell-labels.test.ts`         | `npm run test:unit`                                                   |
| Docs: PLAN screens and API (`stats`, shell, palette, views, CSV), README "Using readykit", D-102                | `docs/PLAN.md`, `README.md`, `DECISIONS`  | by hand                                                               |
| Version 0.4.0                                                                                                   | `package.json`, `package-lock.json`       | backups record it as `app_version`                                    |

Notes: the offline page cannot use `AppShell` (prerendered, no session), so its navigation copies
the sidebar's and bottom nav's look with scoped styles. Item lists there stay lists (the offline
e2e counts `li` rows). Decision D-102.

### 9.9 — Type-in tags, multi-tag filter and bulk tagging (v0.4.1) ✅

| Requirement                                                                                                                                                             | Where                                              | Tested by                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Tag value helpers: split comma text, clean names, `tagKey`, `new:` values, chip de-duplication                                                                          | `src/lib/tags.ts`                                  | `unit/tag-input.test.ts`                                                            |
| `resolveTags` (ids or names; loose match, oldest wins, create with history, write access, 30 cap, 80 chars)                                                             | `services/taxonomy.ts` (`insertTaxonomy` shared)   | `integration/taxonomy.test.ts` (both DBs)                                           |
| Item create/update accept `new:<name>` and `tags_text`; atomic with the item; history unchanged in shape                                                                | `services/items.ts`                                | `integration/items.test.ts`                                                         |
| `TagInput.svelte`: chips + ARIA combobox/listbox, highlighted suggestions, Enter/comma/paste/Backspace/arrows/Esc, "Create “x”"; no-JS fallback (text, or multi-select) | `components/TagInput.svelte`, `ItemForm.svelte`    | e2e `desktop/tags.e2e.ts`, `tags.e2e.ts` (phone)                                    |
| Item page tag chips link to the list filtered by that tag                                                                                                               | `routes/c/[cid]/items/[id]/+page.svelte`           | e2e `desktop/tags.e2e.ts`                                                           |
| Multi-tag filter: repeated `tag=` (sorted, unique, ≤ 20), AND in `listItems` (`tagIds`), one chip per tag                                                               | `item-filters.ts`, `services/items.ts`, items page | `unit/item-filters.test.ts`; `integration/items.test.ts`; e2e `desktop/tags.e2e.ts` |
| `bulkTagItems` (≤ 500 live items of the collection, add by value, remove by id, history per changed item)                                                               | `services/items.ts`                                | `integration/items.test.ts` (both DBs)                                              |
| Items page: row and select-all checkboxes (writers), sticky bulk bar, `?<query>&/bulkTags`, "N items changed"                                                           | `routes/c/[cid]/items/+page.*`                     | e2e `desktop/tags.e2e.ts`                                                           |
| Version 0.4.1                                                                                                                                                           | `package.json`, `package-lock.json`                | by hand                                                                             |

Notes: no schema change. The row checkboxes sit in the item cell (so the first-column locators and
the phone card layout are unchanged) and are named by `aria-label` "Select ‹item›", which adds no
text that `getByText` could find. The bulk form's fields are `item_id`, `add_tag` and `drop_tag`:
a control named `remove` shadows `HTMLFormElement.remove()`, which Svelte calls when the bar goes
away. Decision D-103.

Gate (both databases): check 0/0 · lint clean · vitest 584 tests in 78 files · build · e2e 98
(40 + 40 phone, 9 + 9 desktop, 2 setup).

### 9.10 — Group rules with several conditions (v0.4.2) ✅

| Requirement                                                                                                                            | Where                                 | Tested by                                    |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | -------------------------------------------- |
| `groupRule` (all/any, is/is not on tag, category, name; 1–20; reads the old single-rule shape), `matchesGroup`, `parseStoredGroupRule` | `services/match.ts`                   | `unit/match.test.ts`                         |
| Group create/update validate every referenced tag and category; members from `matchesGroup`                                            | `services/groups.ts`                  | `integration/groups.test.ts` (both DBs)      |
| Numbered condition rows from the form                                                                                                  | `server/group-form.ts`                | `unit/forms.test.ts`                         |
| Rule builder: Match all/any, rows with kind + value, add/remove (works without JavaScript)                                             | `components/GroupForm.svelte`         | e2e `groups.e2e.ts`, `desktop/groups.e2e.ts` |
| Readable rule summary on the group page                                                                                                | `routes/c/[cid]/groups/[gid]/+page.*` | e2e `desktop/groups.e2e.ts`                  |
| Version 0.4.2                                                                                                                          | `package.json`, `package-lock.json`   | by hand                                      |

Notes: no schema change; kit template lines are unchanged. The kind select is labelled
"Condition ‹n›", a substring of the value labels ("Tag for condition ‹n›"), so tests match it with
`exact: true`. Decision D-104.

Gate (both databases): check 0/0 · lint clean · vitest 594 tests in 78 files · build · e2e 100
(40 + 40 phone, 10 + 10 desktop, 2 setup).

### 9.11 — Consumable items and Inspect on every item (v0.5.0) ✅

| Requirement                                                                                                     | Where                                                                 | Tested by                                                                 |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Migration `0004_item_consumable` with the best-guess backfill; backup upgrader with the same guess              | `db/migrations/0004_item_consumable.ts`, `services/backup.ts`         | `integration/migrations.test.ts`, `integration/backup.test.ts` (both DBs) |
| `consumable` on create/update; kits refused; `useItem` refuses non-consumables                                  | `services/items.ts`, `services/usage.ts`                              | `integration/usage.test.ts`                                               |
| Item form checkbox (ticks itself for a new batched item); badge; Use only on consumables; dashboard rotate link | `ItemForm.svelte`, `items/[id]/+page.svelte`, `services/dashboard.ts` | e2e `use.e2e.ts`, `desktop/dashboard.e2e.ts`                              |
| Items list filter `consumable=yes\|no`, CSV column, API `?consumable=1\|0`                                      | `server/item-filters.ts`, `items/export.csv`, `api/v1/items`          | `unit/item-filters.test.ts`, e2e `desktop/items.e2e.ts`                   |
| `generalPoint`, `inspectItem` (point or general, one transaction, form checked first)                           | `services/inspections.ts`                                             | `integration/inspections.test.ts`                                         |
| Inspect page: choose a check or a general check; shared result fields                                           | `items/[id]/inspect/`, `InspectionFields.svelte`                      | e2e `desktop/inspect.e2e.ts`, `inspections.e2e.ts`                        |
| Version 0.5.0                                                                                                   | `package.json`, `package-lock.json`                                   | by hand                                                                   |

Notes: the item page now has two "Inspect" links when an item has checks, so the existing e2e
scopes the per-check one to the `points` list. Decisions D-105 and D-106.

Gate (both databases): check 0/0 · lint clean · vitest 603 tests in 78 files · build · e2e 104
(40 + 40 phone, 11 + 11 desktop, 2 setup).

### 9.12 — CSV import, write API, account-wide keys (v0.6.0) ✅

| Requirement                                                                                                                      | Where                                                                                                  | Tested by                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Migration `0005_account_tokens` (nullable collection, table rebuild); backup upgrader                                            | `db/migrations/0005_account_tokens.ts`, `services/backup.ts`                                           | `integration/migrations.test.ts` (both DBs)                                           |
| Account-wide keys: principal, `accessFor`, create/list/revoke; Settings choice "All my collections"                              | `services/tokens.ts`, `server/api.ts`, `settings/`                                                     | `integration/api-v1.test.ts`, `integration/tokens.test.ts`, e2e `integrations.e2e.ts` |
| `/api/v1/collections/{cid}/…` tree, `/collections`, older paths kept for bound keys                                              | `server/api-handlers.ts`, `routes/api/v1/**`                                                           | `integration/api-v1.test.ts`, `unit/openapi.test.ts`                                  |
| Write endpoints: items, batches, points, inspections, locations, categories, tags, shopping; PATCH partial; names in item bodies | `server/api-handlers.ts`, `services/items.ts` (`patchItem`), `services/import.ts` (`resolveItemNames`) | `integration/api-v1.test.ts`                                                          |
| CSV parser (RFC 4180, undoes the formula guard)                                                                                  | `server/csv.ts`                                                                                        | `unit/csv.test.ts`                                                                    |
| Import service: plan, apply in one transaction, matching, references, unchanged rows                                             | `services/import.ts`                                                                                   | `integration/import.test.ts` (both DBs)                                               |
| Import page with preview, template download; `notes` in the export; 5 MB body limit                                              | `items/import/`, `items/export.csv`, `server/body-limit.ts`                                            | e2e `desktop/import.e2e.ts`                                                           |
| OpenAPI: both trees from one table, request schemas                                                                              | `server/openapi.ts`                                                                                    | `unit/openapi.test.ts`                                                                |
| Version 0.6.0                                                                                                                    | `package.json`, `package-lock.json`                                                                    | by hand                                                                               |

Decisions D-107 to D-109.

Gate (both databases): check 0/0 · lint clean · vitest 650 tests in 83 files · coverage (lines)
94.6% · build · e2e 108 (41 + 41 phone, 12 + 12 desktop, 2 setup).

### 9.13 — Kits checked against minimums, bulk move (v0.7.0) ✅

| Requirement                                                                               | Where                                            | Tested by                                                                           |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Kit status lists contents below their minimum (non-expired stock), counts unchecked items | `services/kits.ts`, item page, `offline/`        | `integration/kit-minimums.test.ts`, e2e `kits.e2e.ts`                               |
| "Set minimums to current counts" (blanks or replace), API `items/{id}/minimums`           | `services/kits.ts`, item page, `api-handlers.ts` | `integration/kit-minimums.test.ts`, `integration/api-v1.test.ts`, e2e `kits.e2e.ts` |
| "Save contents as template"                                                               | `services/kits.ts`, item page                    | `integration/kit-minimums.test.ts`                                                  |
| Bulk "Move to" a location or kit                                                          | `services/items.ts`, `items/+page.*`             | `integration/kit-minimums.test.ts`, e2e `desktop/tags.e2e.ts`                       |
| Version 0.7.0                                                                             | `package.json`                                   | —                                                                                   |

Decision D-110.

Gate (both databases): check 0/0 · lint clean · vitest 664 tests in 85 files · coverage (lines)
94.7% · build · e2e 112 (42 + 42 phone, 13 + 13 desktop, 2 setup).

### 9.14 — Camera capture, past inspections (v0.8.0) ✅

Issues #1 and #5.

| Requirement                                                                               | Where                                                                               | Tested by                                                   |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| "Take photo": in-app viewfinder, several shots in a row, upload queue; `capture` fallback | `components/CameraCapture.svelte`, `components/Attachments.svelte`                  | e2e `camera.e2e.ts` (Chromium fake camera; fallback input)  |
| Past tab on the Inspections page (newest first, keyset paging)                            | `services/inspections.ts` `listCollectionInspections`, `routes/c/[cid]/inspections` | `integration/inspections.test.ts`, e2e `inspections.e2e.ts` |
| Inspection page in full; `?saved=1` keeps the confirmation; opens with a trashed item     | `services/inspections.ts` `getInspectionDetail`, `inspections/[iid]`                | `integration/inspections.test.ts`, e2e `inspections.e2e.ts` |
| Point history and item History link to the inspection                                     | point page, `components/HistoryList.svelte`                                         | e2e `inspections.e2e.ts`                                    |
| Migration `0006_history_inspection_ids` + backup upgrade link older History entries       | `services/inspection-history-link.ts`, `db/migrations/0006_*`, `services/backup.ts` | `integration/inspection-history-link.test.ts` (both DBs)    |
| Theme toggle e2e waits for the save before reloading (was flaky)                          | `tests/e2e/desktop/shell.e2e.ts`                                                    | —                                                           |
| Version 0.8.0                                                                             | `package.json`, `package-lock.json`                                                 | —                                                           |

Decisions D-111, D-112. The 0006 matcher was previewed read-only against a live collection before
release: every inspect entry linked to exactly one inspection.

Gate (both databases): check 0/0 · lint clean · vitest 704 tests in 88 files · coverage (lines)
94.8% · build · e2e 118 (45 + 45 phone, 13 + 13 desktop, 2 setup).

### Phase 9 summary

- 8 sub-phases (9.1–9.8), each committed after a passing gate. Two additive migrations:
  `0002_user_prefs` (a `users.prefs` column) and `0003_saved_views` (a table); both have backup
  upgraders, and backups from 0.3.0 restore on both databases.
- New: desktop shell (sidebar, top bar), themes and per-user appearance, dashboard charts and
  widgets, items table with sort, attention filters and CSV export, quick find (`Ctrl K`), saved
  views, `GET /api/v1/stats`. Decisions D-91 to D-102.
- Final gate (both databases): check 0 errors / 0 warnings · lint clean · vitest 564 tests in 75
  files (unit, int-sqlite, int-postgres) · coverage (lines): services 97.0%, notify 99.1% · build ·
  e2e 94 (38 + 38 phone, 8 + 8 desktop at 1440×900, 2 setup).
- Version **0.4.0**.
