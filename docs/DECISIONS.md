# Implementation decisions

Choices made where [PLAN.md](PLAN.md) is silent or ambiguous, each with the reason. The plan's
"Decisions", "Rules", "Release split" and "Deferred" sections are binding and are not repeated here.

## Toolchain

- **D-01 · Current major versions.** SvelteKit 3 (config lives in `vite.config.ts`), Svelte 5 (runes),
  Vite 8, Kysely 0.29, Better Auth 1.7, Paraglide JS 3, Vitest 5, TypeScript 6, ESLint 10. These were
  the current releases when the project started. SvelteKit 3 requires Node ≥ 22.17, so `engines` says so.
- **D-02 · `#lib/*` subpath imports with explicit extensions.** SvelteKit 3 deprecates `$lib` in favour
  of package.json subpath imports. Its tsconfig enables `allowImportingTsExtensions`, so server modules
  are imported as `#lib/server/x.ts`. This works the same in Vite, Vitest and svelte-check.
- **D-03 · Paraglide's inlang plugin is installed from npm, not a CDN.** The scaffold loaded the
  message-format plugin from jsDelivr at build time. `project.inlang/settings.json` now points at
  `node_modules/@inlang/plugin-message-format`, so builds are reproducible and need no network
  (this also avoids a third-party request during Docker builds).
- **D-04 · Locale strategy `baseLocale`.** English is the only locale at launch, so there are no
  localized URLs or locale cookies. Adding a language = add `messages/<locale>.json`, add the locale to
  `settings.json`, and switch the strategy to `['cookie', 'preferredLanguage', 'baseLocale']`.
- **D-05 · Hard-coded UI string check = `scripts/check-i18n.js`.** It parses every `.svelte` file with
  the Svelte compiler and fails on markup text that contains a letter (any script), and on literal
  letters in user-visible attributes (`placeholder`, `title`, `alt`, `label`, `aria-*`). The escape hatch
  is an explicit `<!-- i18n-ignore -->` before the node (used for unit codes such as `gal`). It runs as
  part of `npm run lint`; `tests/unit/i18n-lint.test.ts` proves it fails on a fixture. Server-produced
  user-facing text (validation errors, digest notifications) also comes from the catalog. Plain `.ts`
  string literals are not scanned: there is no reliable way to tell UI text from identifiers there.

## Data and portability

- **D-06 · Decimals = `double precision` + rounding.** The plan requires decimal quantities and
  portable types. `numeric` behaves differently on the two engines (exact on Postgres and returned as a
  string; float affinity on SQLite). `double precision` behaves the same on both, and every arithmetic
  result is rounded to 6 decimal places in one helper (`services/qty.ts`), so 0.1 + 0.2 stores as 0.3.
- **D-07 · Booleans are INTEGER 0/1** on both engines (portable; SQLite has no boolean type).
- **D-08 · Better Auth owns `users`, `sessions`, `accounts`, `verifications`** (mapped to snake_case
  table and column names). The plan's `users.password_hash` and `users.oidc_sub` live in Better Auth's
  `accounts` table: the `credential` row holds the password hash, and an OIDC row holds the subject in
  `account_id`. The plan's other user columns (`unit_system`, `is_instance_admin`) are Better Auth
  "additional fields" on `users`.
- **D-09 · Better Auth runs in "portable" storage mode on both engines.** Its Kysely adapter is
  configured with `type: 'sqlite'` semantics (dates as ISO text, booleans as 0/1, JSON as text) on
  Postgres too, so the auth tables follow the same portable rules as every other table and
  backups restore across engines. Its runtime schema check is disabled, because our migrations own the
  schema; auth flows are covered by integration and e2e tests on both engines instead.
- **D-10 · Which tables are "domain" tables.** `deleted_at` (soft delete) is on every table a person can
  trash. System tables (`memberships`, `history`, `api_tokens`, `units`, `instance_settings`, auth tables,
  join tables, `search_documents`) are not user-trashable and have no `deleted_at`; every
  collection-owned one still carries `collection_id`.
- **D-11 · Migrations are forward-only**, bundled as a static list (no filesystem scanning, so they work
  in the bundled server). `SCHEMA_VERSION` = the name of the last migration; backups record it.
- **D-12 · Search index storage.** Item search text lives in a portable `search_documents` table
  (one row per item). Each `SearchProvider` creates its own dialect-specific index structures at startup:
  an FTS5 virtual table on SQLite and a GIN `tsvector` expression index on Postgres. All dialect SQL stays
  inside `src/lib/server/search/`.

## Testing and CI

- **D-13 · S3 test backend is RustFS** (`rustfs/rustfs:1.0.7`), an S3/MinIO-compatible server. MinIO no
  longer publishes public container images (both `minio/minio` and `quay.io/minio/minio` refuse anonymous
  pulls), so a MinIO container could not be used.
- **D-14 · Test services come from `tests/docker-compose.yml`** (Postgres 16 + RustFS, bound to 127.0.0.1,
  Postgres on tmpfs), started by Vitest's global setup. Each test file gets a brand-new database (a temp
  SQLite file, or `CREATE DATABASE` on the throwaway Postgres). `KEEP_TEST_SERVICES=1` keeps the
  containers between runs; `TEST_SERVICES=external` skips Docker (CI provides the services).
- **D-15 · E2E runs once per database.** Playwright starts two production servers (SQLite on :4173,
  Postgres on :4174) with fresh databases, and every e2e test runs against both. `E2E_DB=sqlite|postgres`
  limits a run to one (used by the CI matrix).
- **D-16 · GitHub workflows are written but not run.** `.github/workflows/ci.yml` (matrix sqlite|postgres)
  and `release.yml` (multi-arch image on tags) exist, but per the build instructions nothing is pushed,
  so they have not run on GitHub. The same commands are run locally (`npm run gate`).

## Runtime

- **D-17 · `server.js` entry point.** It copies `APP_URL` to adapter-node's `ORIGIN` (needed for CSRF
  checks and absolute URLs), so users set one variable, then starts `build/index.js`.
- **D-18 · Container runs as the `node` user (uid 1000)** with `/data` as the only volume (SQLite file,
  local attachments, generated auth secret).

## Phase 2 — Core

- **D-19 · Served from the root of its own origin.** No `paths.base` support; links are plain hrefs
  (the `svelte/no-navigation-without-resolve` lint rule is off for that reason). Run it on its own
  host name behind a reverse proxy.
- **D-20 · Accounts and registration.** The first account created on an empty server becomes the
  instance admin. After that, sign-up is closed unless the admin turns on "Allow anyone to create an
  account" (instance setting, default off). Collection owners add members by the email of an existing
  account; there are no email invitations (no mail server in v1).
- **D-21 · Generated auth secret.** If `AUTH_SECRET` is unset, a random secret is generated on first start
  and kept in `DATA_DIR/auth-secret` (mode 600), so `docker run -v data:/data` works and sessions survive
  restarts.
- **D-22 · Non-members get 404, not 403.** A collection you are not a member of is indistinguishable from
  one that does not exist (pages, files, actions). Members without the needed role get 403.
- **D-23 · Attachments allow-list:** JPEG, PNG, WebP, GIF, PDF and plain text (`.txt`/`.md`), detected
  from the file's bytes, not its name or declared type. The server refuses HEIC (415): the browser
  converts HEIC/HEIF to JPEG (`heic-to`, loaded only when needed) and downscales photos to a 2048 px long
  edge before upload. Thumbnails (320 px JPEG) are made on the server with `sharp`. The first photo of an
  owner becomes its main photo. Files are served with `Content-Security-Policy: sandbox` and `nosniff`.
- **D-24 · Location delete requires an empty location** (no live sub-locations or items):
  `location_not_empty`. Things are never silently re-parented.
- **D-25 · Restore requires a live parent.** An item inside a trashed kit or location, or a batch of a
  trashed item, cannot be restored on its own (restore the parent first). Kit contents trashed together
  with their kit (same `deleted_at`) are listed under the kit and come back with it.
- **D-26 · Purge semantics.** Purge is a hard delete from the trash; it also deletes the stored files after
  the transaction commits. A location can only be purged once nothing (live or trashed) references it.
  Purging a batch keeps usage rows (their `batch_id` becomes null); purging a category clears it on items.
- **D-27 · Tracking switch.** Simple → batched turns the current quantity into one initial batch (no
  dates). Batched → simple sums the live batches into the quantity and moves the batches to the trash.
- **D-28 · Items may be "not placed yet"** (no location and not in a kit), e.g. while on order.
- **D-29 · Forms work before hydration.** Text inputs use `defaultValue`, so text typed before the page's
  JavaScript has loaded survives hydration (found by e2e on fast typing; slow phones would hit it too).

## Phase 3 — Inspections

- **D-30 · One "soon" window per collection.** "Due soon" and "expiring soon" on the dashboard use the
  collection's `digest_days` (default 14, editable in collection settings as "Due-soon window"); the same
  number is the digest's look-ahead in phase 8. Rotate soon uses each item's `rotate_window_days`.
- **D-31 · Points without an interval** are due once (first-inspection catch-up) and then never again,
  unless `cap_at_expiry` makes them due at the earliest expiry. "Earliest expiry" only counts live
  batches with quantity > 0 (a used-up batch no longer caps anything).
- **D-32 · Inspection dates.** Default today (collection time zone); back-dating is allowed, future dates
  are refused. A back-dated inspection never moves `last_done_on` backwards.
- **D-33 · Recount.** On simple items the counted quantity becomes the item's quantity (with history).
  On batched items it is only recorded on the inspection, because a total cannot be split across batches
  safely; the UI says so.
- **D-34 · An "OK" inspection clears "needs first test".** Attention/failed results do not.
- **D-35 · Inspect flow order:** checklist → result → date → optional recount → notes → save; photos are
  added on the confirmation screen right after saving (same upload path, so HEIC conversion applies),
  which also shows the new next due. Checklist text is plain text: lines starting with `-`, `*`, `+` or
  `1.` become tick boxes (not saved; they guide the person). No HTML/markdown rendering.
- **D-36 · Sweep schedule.** The next_due sweep runs once at start-up and daily at `SWEEP_TIME` in the
  server's time zone (`TZ`). It also recomputes points in the trash, so a restore is already correct.
  `next_due` does not depend on "today", so the sweep is a consistency net, not what makes things overdue.
- **D-37 · Retired items are left out** of overdue/due/expiring/rotate/restock lists. Items in the trash
  and their points are left out everywhere; a point of a trashed item cannot be inspected.
- **D-38 · Template match rules.** A line matches a kit content when **all** the criteria it sets hold
  (tag id, category id, name contains — case- and accent-insensitive). At least one criterion is
  required. "Have" = usable stock of matching contents: a simple item's quantity, or the sum of its
  batches that are not expired (expiry on today still counts). Contents = all live, non-retired
  descendants, so kits inside kits count.
- **D-39 · Kit "due"** means a point on the kit or a content has `next_due` ≤ the collection's today
  (overdue or due today). "Due soon" does not make a kit due.
- **D-40 · A template in the trash** no longer contributes lines (the kit shows "no template"); restore
  brings the checklist back; purge unlinks kits (`kit_template_id` → null).
- **D-41 · Use form.** Batched: one quantity box per batch with stock (earliest expiry first, all
  empty); rows left empty are ignored; nothing entered → `batch_required`. A batch listed twice →
  validation. Using more than a batch (or a simple item) holds → `insufficient_quantity`. No reason is
  preselected except `?reason=rotation` (the rotate-soon link), which also pre-ticks "add replacement".
- **D-42 · Shopping list.** One open auto row per item, updated in place (reason `restock_flag` wins
  over `below_min`; quantity = min − stock when below min). It is dismissed automatically when the need
  goes away, or the item is trashed/retired; it comes back on restore. "Add replacement" after a Use is
  a separate manual row (reason `rotation`, quantity = amount used), linked to the item. Marking an auto
  row bought does not change stock; stock changes come from adding batches/quantity.
- **D-43 · Bottom navigation** gets a Shopping tab; kit templates live under "More".
- **D-44 · Group amounts.** A member's amount is quantity × size, or the quantity itself when the
  counting unit is measurable ("3 gal") or a known count unit ("12 ea"). It is converted to the group's
  `display_unit`; the total, target and member amounts are then shown in the viewer's system (a metric
  viewer sees a gallon group in litres). Target and daily need are entered in the display unit.
  Days of supply = total ÷ daily need (shown rounded down to 0.1 day); progress may exceed 100%.
- **D-45 · Not counted.** Members whose amount cannot be converted are listed under "Not counted" with
  a reason: _no size set_ (plain count or unknown size unit) or _measured differently_ (another dimension).
  They are never added. Trashed and retired members drop out of totals; batched members count all live
  batches (expired stock is still stock — the expiry lists flag it).
- **D-46 · Rule groups** reuse the kit-template match rule (D-38) over the whole collection; kits
  themselves are never members (their contents are). Members of a rule group cannot be added by hand.
- **D-47 · Groups never contain groups.** The plan's data model has no group-to-group link, so the
  "explicitly made so" roll-up is not built; each group is independent (drinking / cooking / cleaning
  water stay separate). Recorded as a known gap, not a deferred feature.
- **D-48 · Location rollups** add everything in the location's subtree (kit contents included, kits and
  retired items not) per dimension, shown in the viewer's system at a readable magnitude; items in
  unknown counting units ("box") are added per unit as typed. Zero totals are hidden.
- **D-49 · Navigation.** Groups live under "More" and as pinned tiles at the top of the dashboard.
- **D-50 · Offline view = one prerendered page.** `/offline` is prerendered at build time (no data in
  it) and cached by the service worker with the app shell. It renders the IndexedDB snapshot with hash
  routes that mirror app URLs (`/offline#/c/<id>/items/<id>`). The service worker redirects any page
  load that fails — network error, or 502/503/504 from a reverse proxy — to `/offline#<same path>`, so
  bookmarks, QR labels (`/l/<slug>`) and the home-screen start URL all open the matching offline view.
  Prerendering skips the app context entirely (`hooks.server.ts` returns early while `building`), so
  building never opens a database.
- **D-51 · Snapshot refresh.** `GET /api/snapshot` (session cookie only, `no-store`, not part of
  `/api/v1`) is fetched after every page load and navigation and on reconnect; concurrent requests are
  coalesced. A change made with an in-page (enhanced) form reaches the snapshot at the next navigation.
- **D-52 · Snapshot contents.** Per collection the user belongs to: locations, live items (with
  quantity, total in the user's unit system, category/tag names), live batches with stock and effective
  expiry, inspection points (checklist, interval, next_due), kit statuses with template lines, groups
  with totals, open shopping rows, and metadata of "available offline" attachments. Kit status and
  group totals are computed by the server; due/overdue/expiring are evaluated in the browser against
  the collection's today (same `dueState` code, now in `src/lib/dates.ts`).
- **D-53 · Privacy of the offline copy.** Loading any page online without a session (e.g. after
  signing out) deletes the snapshot and the offline files; a different user signing in on the same
  device replaces them. The snapshot never contains collections the user is not a member of.
- **D-54 · Read-only while offline.** When the browser reports offline, every control inside a POST
  form and every file input is disabled and a banner says "Offline — read only" (a capture-phase submit
  guard catches the rest). The offline view itself has no edit controls. A server that is down while
  the browser is online is detected on the next navigation (service worker), not by polling.
- **D-55 · Offline files.** Attachments marked "available offline" are fetched by the page into the
  `readykit-files` Cache Storage bucket; unmarked or deleted ones are evicted on the next refresh. The
  worker serves `/c/*/files/*` network-first and falls back to that cache (503 otherwise). The storage
  indicator shows offline file count/size and `navigator.storage.estimate()`; persistent storage is
  requested (best effort).
- **D-56 · Service worker layout.** SvelteKit 3 expects `src/service-worker/` with its own tsconfig
  (`$app/tsconfig/service-worker`); `npm run check` typechecks it with `tsc`. The shell cache is named
  from a hash of the asset list because `$app/env`'s `version` is not available inside a worker.
- **D-57 · App icon.** readykit has its own icon (`static/icons/icon.svg`; PNGs generated by
  `scripts/make-icons.js`), replacing the template's Svelte favicon; web app manifest at
  `/manifest.webmanifest` with `display: standalone`.
- **D-58 · Auto shopping rows a person closed stay closed while the need lasts.** Marking an auto row
  bought or dismissed (always via `setShoppingStatus`, which writes history) stops the sync from adding
  a new row for the same item until the need ends (stock back at the minimum, flag cleared, item
  retired/trashed). When the need ends those closed rows are removed from the list (soft-deleted), so
  the next shortage gets a fresh row. Rows the system closed itself stay in the "bought and dismissed"
  list and never hold anything back. No schema change was needed (history tells the two apart).
- **D-59 · "Add replacement" defers to an existing auto row.** If, after the Use, an open auto row
  (below minimum / restock flag) already asks for the item, no manual "rotation" row is added.
- **D-60 · Trashed tags and categories match nothing** in template lines and rule groups (until
  restored); after a purge the reference stays and still matches nothing. The editors show such a
  reference as "(removed tag — choose another)", and saving it is refused, so the person sees why a
  line became unmet.
- **D-61 · Manual group members that are retired or in the trash** are listed under "Not counted"
  ("retired or in the trash") with a Remove button, instead of disappearing.
- **D-62 · Snapshot refresh cadence** (amends D-51): after every full page load, after every form
  submission, on reconnect, and at most once a minute during other in-app navigation.
- **D-63 · What a backup contains.** Every table except `sessions`, `verifications` (everyone signs in
  again after a restore) and `search_documents` (rebuilt after the restore), plus every attachment
  file and thumbnail, trashed ones included (the trash is restorable). Accounts keep their password
  hashes (Better Auth scrypt, independent of `AUTH_SECRET`), so people sign in with the same
  passwords on the new instance. Tables are read in one transaction (`repeatable read` on
  PostgreSQL), so the copy is consistent. A file already missing from storage is listed in
  `manifest.missing_files` instead of failing the backup.
- **D-64 · Backup format.** `manifest.json` (`format: "readykit-backup"`, `format_version: 1`,
  `app_version`, `schema_version` = last migration name, `source_dialect`, `created_at`, collections,
  row counts, file count, missing files), `tables/<table>.json` (arrays of rows; every column is text,
  a number or null, so rows move between SQLite and PostgreSQL unchanged), `files/<storage key>`.
- **D-65 · Restore is check first, then apply.** The upload is unpacked into
  `DATA_DIR/restore/<random token>` and validated (manifest, versions, every table present with the
  manifest's row count, only known tables/columns, scalar values only, collections match, every
  referenced file present, no links/directories/duplicates/unexpected paths, unpacked size limit).
  Nothing changes until the admin confirms on the summary page. Uploads nobody confirms are removed
  after a day. Foreign keys are checked by the database during the apply transaction; a backup whose
  rows do not fit together is refused and the instance is left as it was.
- **D-66 · "Empty instance" and the typed confirmation.** An instance with no collections (only
  accounts and settings) is empty: the admin who just signed up on a fresh install restores
  directly. Otherwise the admin types `REPLACE` (a fixed, untranslated word, so the server can check
  it in any UI language) and everything is replaced. Old attachment files are removed from storage
  after the new data is committed. Everyone, including the admin, is signed out and signs in with
  the backup's accounts.
- **D-67 · Older backups.** `BACKUP_UPGRADES` holds one upgrader per migration that changes a
  backed-up table; a backup made with an older schema is upgraded step by step before validation. A
  newer or unknown schema/format version is refused (`backup_version_unsupported`). There is only
  the initial schema so far, so the mechanism is tested with injected upgraders.
- **D-68 · Request size limits.** adapter-node's global `BODY_SIZE_LIMIT` (512 KB default) would
  reject attachments and backups, so `server.js` lifts it and readykit enforces limits per route
  (`src/lib/server/body-limit.ts`): attachment uploads `UPLOAD_MAX_MB` (+256 KB of form overhead),
  backup uploads `RESTORE_MAX_MB` (new, default 4096), everything else 1 MB. Declared lengths over the
  limit get 413 right away; streamed bodies are cut off once they pass it. A backup may unpack to at
  most 4 × `RESTORE_MAX_MB`. Setting `BODY_SIZE_LIMIT` yourself still works as an outer cap.
- **D-69 · Backup download is streamed** as it is written (no temporary copy on the server). If
  reading storage fails part way, the download is aborted, so a browser never saves a truncated
  file as complete.
- **D-70 · Backup upload needs JavaScript.** The file is sent as the raw request body
  (`POST /admin/restore/upload`), so the server can stream it to disk instead of buffering a
  multipart form of up to `RESTORE_MAX_MB` in memory. The page says so in a `<noscript>`.
