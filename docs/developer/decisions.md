# Implementation decisions

Choices made where [the design plan](design-plan.md) is silent or ambiguous, each with the reason. The plan's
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

## Phase 8 — Integrations (v0.2) and OIDC (v0.3)

- **D-71 · Tokens are hashed and shown once.** API tokens and calendar links are `rk_` + 43
  url-safe random characters (256 bits). Only a SHA-256 hash is stored, so a database leak does
  not leak working tokens, and the plain token is shown exactly once. A token belongs to one person
  and one collection, and its access is always the lower of its scope and the person's current
  role: a viewer cannot create a write token, and a token stops working when its owner leaves the
  collection. `last_used_at` is updated at most once a minute.
- **D-72 · The API takes Bearer tokens only.** `/api/v1` ignores session cookies, so it needs no
  CSRF protection and a token's scope always applies. 401 responses carry
  `WWW-Authenticate: Bearer`. `/api/v1/openapi.json` is public (it describes the API, not data).
  The OpenAPI document is written by hand and a unit test walks the route files to keep it and the
  routes in step.
- **D-73 · Calendar feed per person per collection.** The plan says "iCal feed per collection";
  readykit makes it a private link for each member of a collection (a token with scope `ical`),
  so a link can be replaced or turned off without affecting anyone else, and it stops working
  when its owner leaves. Any problem with the link (unknown, revoked, wrong scope, owner gone)
  returns a plain 404, so links cannot be probed. Events are all-day: inspection due dates and
  batch expiry dates of live, non-retired items.
- **D-74 · Notifier secrets are stored but never shown.** The webhook signing secret and the ntfy
  token are needed to send, so they are kept in `notifiers.config`. The UI only shows whether one
  is set, and the change history stores `•••` in their place. Notifiers are deleted for real (no
  trash): they hold no inventory data and their secret should go. URLs are shown and recorded with
  their credentials masked: `user:pass@`, the Apprise key (`/notify/<key>`), the ntfy topic (on a
  public server the topic name is the password) and any query string.
- **D-75 · One digest a day, claimed, not retried.** Every minute the scheduler looks for
  collections whose digest time (collection time zone) has passed and whose `last_digest_on` is not
  today. It claims each one with a conditional update before sending, so two replicas never both
  send. A failed send is shown on the notifier (`last_error`) and not retried until the next day,
  so a broken receiver is not hammered and nobody gets the same digest twice. Empty digests are not
  sent. Each notifier's `lead_days` is its look-ahead window; the collection's due-soon window is
  only the default for new notifiers. Outgoing requests time out after 10 s and do not follow
  redirects. An unexpected error in one notifier (an unreadable stored config,
  a database error) is recorded on that notifier and does not stop the others. _Send test_ uses
  the same base URL as the real digest (`APP_URL`, else `http://localhost:PORT`; never the request's
  Host header, which a client controls), and the admin page and the notifier settings warn when
  `APP_URL` is not set.
- **D-76 · Profile form action renamed.** The user settings page now has several forms (profile,
  calendar, tokens), so its profile action moved from `default` to `?/profile`.
- **D-77 · Open Food Facts is opt-in and minimal.** The lookup is an instance setting, off by
  default (the plan's "per-instance setting"), because it sends codes to a third party. Only codes
  of 8–14 digits are sent, only when no item in the collection has them, and the request carries
  `User-Agent: readykit/<version>` and nothing else about the instance. The result only pre-fills
  the new-item form (name; brand into notes; size and unit when the printed quantity has a known
  unit, using the first amount with a unit, i.e. one unit of a multipack). A failed or slow
  lookup (5 s) just leaves the form empty. `OPEN_FOOD_FACTS_URL` allows a mirror and the test stub.
- **D-78 · Barcodes: one live item per code per collection; scanning in the browser.** A code may
  be on only one item in a collection (adding it again names the item that has it), so a scan has
  one answer. Codes are 1–200 printable ASCII characters without spaces. A scan of a readykit
  location label (`…/l/<slug>`) opens the location. The camera scanner uses the native
  `BarcodeDetector` when available, otherwise the `barcode-detector` ponyfill whose zxing WASM file
  is bundled and served by readykit (the library's default is a CDN; that would break offline
  networks and leak usage). Reading a code from a photo is offered too: it needs no camera
  permission and works on plain HTTP. Creating an item from a scan saves the item and its barcode
  in one transaction. Trashed items keep their codes: a code
  on a trashed item cannot be given to another item (the message says it is in the trash), so
  restoring never creates a double. The rule is checked inside the write transaction, not by a
  unique index, so two simultaneous adds on PostgreSQL could still both succeed; the scan page then
  lists both items. Removing a barcode deletes it (the change history keeps it).
- **D-79 · QR label sheet.** Letter or A4, 2 × 5 labels with dashed cut lines; each label has the
  QR code (error correction M) for `APP_URL/l/<label_slug>`, the location name and its path. Labels
  use the standard PDF fonts (no font files shipped), which only cover WinAnsi (Latin) characters;
  anything else is printed as `?`. The plan put the sheet under Settings; it is under **More › QR
  labels** (next to the other collection tools) and every location page links to its own label.
- **D-80 · OIDC through Better Auth's generic OAuth plugin**, provider id `oidc`, redirect URI
  `APP_URL/api/auth/callback/oidc`. Endpoints come from discovery, ID tokens must verify against
  the provider's JWKS (`requireIdTokenVerification`), with nonce binding and PKCE always on. The
  display name comes from `name`, then `preferred_username`, then the part of the email before
  `@`.
- **D-81 · Required claim is checked at every sign-in.** `OIDC_REQUIRED_CLAIM`/`VALUE` are
  enforced in Better Auth's `validateUserInfo`, which runs on account creation, linking and every
  later sign-in, so removing someone from the group at the provider locks them out of readykit
  too (at their next sign-in; existing sessions run out normally). The claim is looked up by its
  exact name (no dotted paths: namespaced claims such as `https://example.com/groups` contain
  dots). A list matches if it contains the value; a string if equal or if it is a space/comma
  separated list containing it; numbers and booleans by their text. The claims are those Better
  Auth uses as the profile: the ID token's, or the userinfo response's when the ID token has no
  email.
- **D-82 · Auto-registration bypasses closed local registration.** With `OIDC_AUTO_REGISTER`
  (default on), the provider (plus the required claim) decides who may get an account, so OIDC
  sign-ups are allowed even when local registration is closed. With it off, the provider cannot
  create accounts at all. The first account on a new instance becomes the instance admin either
  way, so with SSO configured the login page no longer forces the first visitor to `/register`.
- **D-83 · No implicit account linking by email.** Better Auth links a provider identity to an
  existing account with the same email only if the local email is verified, and readykit never
  verifies emails. That default is kept: otherwise someone could register a local account with
  another person's address and later receive that person's SSO identity. Instead, a signed-in
  person connects their account explicitly (Settings › Single sign-on › Connect, `/sso/link`).
  The login page explains the `account_not_linked` case.
- **D-84 · Disabling local login.** `OIDC_DISABLE_LOCAL_LOGIN` turns off Better Auth's email and
  password feature and its endpoints (sign-in, sign-up, password change and reset return 404),
  hides the password form, and sends `/register` to `/login`.
- **D-85 · Admin status.** The admin page shows the database engine, a live storage check, and the
  OIDC setup (issuer, redirect URI to register, rule, auto-registration, local login, number of
  connected accounts). Secrets are never shown.
- **D-86 · `LOG_LEVEL` is applied by silencing lower console levels.** readykit logs through
  `console`; at start-up the methods below the configured level become no-ops. No logging library.
- **D-87 · Version 0.3.0.** Phase 8 completes v0.2 (integrations) and v0.3 (OIDC, docs), so
  `package.json` is 0.3.0. The version appears in backups (`app_version`) and the Open Food Facts
  User-Agent.
- **D-88 · OIDC configuration rules.** With OIDC enabled, `APP_URL` is required (start-up fails
  otherwise): the redirect URI sent to the provider and the one shown on the admin page must be
  the same, and without `APP_URL` Better Auth would send `http://localhost:PORT/…`.
  `OIDC_DISABLE_LOCAL_LOGIN=true` with `OIDC_AUTO_REGISTER=false` is refused, because nobody could
  ever create an account. On a new instance the login page always offers "Create an account"
  (unless passwords are off), so the first admin can be created either way.
- **D-89 · API restock requires a boolean flag.** `POST /api/v1/items/{id}/restock` needs
  `restock_flag` as a JSON boolean; a missing or non-boolean value is a 400, never a silent "clear".
  This matches the OpenAPI document, which already marked it required.
- **D-90 · Zero-config HTTP works (found by the container smoke test).** Without `ORIGIN`,
  adapter-node builds request URLs from the Host header and assumes `https` unless a protocol
  header says otherwise. A plain `docker run -p 3000:3000 -v data:/data readykit` therefore saw
  `https://…` URLs, and SvelteKit's CSRF check refused every form the browser posted: nobody could
  even register. The e2e servers always set `APP_URL`, so this was never exercised. When neither
  `APP_URL`/`ORIGIN` nor `PROTOCOL_HEADER` is set, `server.js` now uses `X-Forwarded-Proto` and
  fills in `http` when a request has none. A cross-site form cannot set that header, so the CSRF
  check still works (the regression test checks both, and fails without the fix). Setting
  `APP_URL` remains the recommendation for production.

## Phase 9 — UI overhaul

- **D-91 · Per-user prefs in one JSON column.** `users.prefs` (migration `0002_user_prefs`, text,
  not null, default `'{}'`) holds theme, accent, density, navigation and dashboard choices as JSON.
  One additive column is safe to forward-migrate on production Postgres, needs no extra query (the
  request hook already reads `users`), and is backed up with `users` (`BACKUP_UPGRADES` fills `'{}'`
  for older backups). Reading is tolerant (`parsePrefs` keeps each valid field and defaults the
  rest); writing is strict (`updatePrefs` validates a patch with zod and merges `nav`/`dashboard`
  one level deep). A custom accent must match `^#[0-9a-f]{6}$`, because it is written into the
  `style` attribute on `<html>`; `htmlAttrs` falls back to the default accent for anything else.
- **D-92 · Themes with `light-dark()` and server-rendered attributes.** Every colour token is a
  `light-dark()` pair, and `<html data-theme>` sets `color-scheme` (`system` follows the OS, `light`
  and `dark` force one), replacing the duplicated `prefers-color-scheme` block. The server writes
  `data-theme`, `data-density` and the accent variables (`--accent-l/-d`, `--accent-text-l/-d`) into
  `app.html` placeholders on every response, so there is no flash of the wrong theme; without a user
  (login, the prerendered `/offline`) the defaults are written. The root layout re-applies them after
  in-page changes and mirrors the prefs to `localStorage`, which the static offline page applies on
  mount. `light-dark()` needs Chrome/Edge 123, Firefox 120, Safari 17.5 (all 2024). Compact density
  applies from 768px only, so phones keep 44px touch targets.
- **D-93 · Two navigations, one visible.** The sidebar (≥768px) and the bottom nav (<768px) are
  both `<nav aria-label="Main">`; the one not in use is `display:none` at that width (never moved
  off-screen), so assistive tech and role queries only ever find one. Shell controls that exist only
  at one width follow the same rule. Shell labels avoid words that field labels use (Name, Search,
  Collection, Kit, Date, …) because hidden elements still count for label lookups. Section titles in
  the sidebar are not headings, so page heading structure is unchanged. One registry
  (`src/lib/nav.ts`) drives the sidebar, `/more`, the landing choices and the palette; Home and
  Your settings cannot be hidden, and hidden pages stay on `/more`.
- **D-94 · Icons are inline SVG from Lucide shapes.** About 30 icons live as shape data in
  `src/lib/icons.ts` (with Lucide's ISC notice) and are rendered by `Icon.svelte` as `aria-hidden`
  SVG with `currentColor` strokes: no icon font, no package, no CDN, nothing fetched at runtime,
  and they follow the theme and accent automatically.
- **D-95 · Metrics are counts, bucketed in JS; no spend.** `collectionStats` counts things (uses,
  batches, inspections, items) rather than summing quantities, because quantities across items are
  in different units. One Use that draws from several batches writes a usage row per batch; it is
  counted once (same item and timestamp). Timestamps are turned into calendar dates in the
  collection's time zone and bucketed in JS (`bucketDates`: Monday weeks, zero-filled, inclusive
  edges), so there is no dialect date SQL. Batches count as "acquired" on `acquired_on` when its
  precision is a day, otherwise on the day they were added. Attention counts are taken from
  `dashboard()` so the numbers always match the home lists. Spend is left out: a batch's `price` is
  per batch in its own optional `currency`, many batches have no price, and month/year acquisition
  dates cannot be placed in a week, so any total would mix currencies or silently undercount.
- **D-96 · Dashboard widgets and charts.** The dashboard is a registry of widgets
  (`src/lib/dashboard/widgets.ts`); the user's layout is stored as the full ordered `{id, hidden}`
  list and `resolveWidgets` drops unknown ids and appends new ones (shown), so adding a widget later
  needs no migration. The page asks `collectionStats` only for the sections the visible widgets
  need. Charts are hand-written inline SVG (no chart library): drawn in pixels at the measured width
  so axis text keeps its size, coloured from CSS tokens so they follow theme and accent, with every
  value also in a "Show data" table. Kit status uses dedicated `--chart-ok/-due/-incomplete/-expired`
  fills (the status text colours are too dark and too close together as fills); the set was run
  through a CVD/contrast validator in both themes. `role="img"` sits on the `<svg>`, not the
  `<figure>`, so the data table is not hidden from assistive tech. The grid uses a container query,
  so its columns follow the space beside the sidebar rather than the viewport.
- **D-97 · CSV export: data headers, formula guard.** `items/export.csv` headers are stable
  snake_case column names (`id`, `name`, `is_kit`, `status`, `tracking`, `quantity`, `unit`,
  `min_quantity`, `location`, `in_kit`, `category`, `tags`, `next_due`, `earliest_expiry`,
  `restock_flag`, `updated_at`). They are data for scripts and spreadsheets, not UI text, so they
  are not translated and are exempt from the i18n rule; renaming one is a breaking change. Files
  are RFC 4180 with CRLF and a UTF-8 BOM (Excel otherwise guesses the encoding). Any text cell
  that starts with `=`, `+`, `-`, `@`, TAB or CR is prefixed with `'` so spreadsheet apps show it
  as text instead of running it as a formula (OWASP CSV injection); numeric columns are written as
  raw numbers, so negative numbers stay numbers. Dates are ISO (`YYYY-MM-DD`), `updated_at` is the
  UTC timestamp. The filename is ASCII in `filename` and full UTF-8 in `filename*`. The export uses
  the session (not an API token), the page's query, up to 10,000 rows, and `no-store`.
- **D-98 · Items list sort and attention filters.** The URL is the state: one canonical query
  string (`toQueryString`) so saved views can compare and store it. Name, last change and location
  sort in SQL, so the row limit keeps the right rows; quantity, next due and expiry need computed
  values and sort in JS after the limit (the page notes when the limit is reached). The final order
  is applied in JS with a locale compare so SQLite and Postgres agree; empty values (no location,
  no due date, no expiry) always go last. A search without an explicit sort keeps relevance order.
  Attention filters reuse the dashboard's rules (`attentionItemIds` shares its queries with
  `dashboard()`), so a KPI tile and the list it opens agree; tiles count points or batches, the list
  shows items, so the numbers can differ. Search results are capped by `searchItemIds` before the
  other filters apply, so a broad search combined with an attention filter can miss matches beyond
  the cap.
- **D-99 · Command palette: its own endpoint, and its keys.** Quick find calls
  `GET /c/<id>/search.json` with the browser session, like the CSV export; it is not under
  `/api/v1`, has no OpenAPI entry and no token access, because its shape (mixed record kinds with
  ready-made links) serves the palette and may change with it. Items and kits use the search
  engine; the smaller lists (locations, templates, groups, categories, tags) are loaded and matched
  in JS with the engines' own normalisation and AND/prefix rule, so both databases return the same
  results. An exact barcode match comes first. Keys: Ctrl+K and Cmd+K toggle it from anywhere
  (taken over from the browser, as most web apps do); `/` opens it only when focus is not in a
  field; in the palette, arrows, Home and End move the active option (Home/End are taken from the
  text caret on purpose), Enter opens it and Ctrl/Cmd+Enter opens the full items list for the
  query. The trigger links keep their `href`, so without JavaScript they still reach the items
  list. A native `<dialog>` with `showModal()` gives the focus trap, inert background and Esc; focus
  returns to where it was. Enter pressed before the debounced results arrive waits for them and
  opens the first result.
- **D-100 · Saved views are personal UI state: no trash, no history.** A view is a title plus the
  canonical items query (`toQueryString`), owned by one person in one collection, like prefs. It is
  private, so reading the collection is enough to make one (viewers too) and nobody else sees it.
  Deleting is final (no trash) and changes are not recorded in history; the rows go with the user
  (on delete cascade) and with their membership. At most 50 per person and collection, titles 1–60
  characters. The query is stored canonical so "is this the current view?" is a string compare;
  ids in it that no longer exist simply filter to nothing, as they would in a bookmarked URL. A
  start page can be `view:<id>`; when that view is gone, `/` falls back to the dashboard.
- **D-101 · Backups: tables added by later migrations (`TABLE_SINCE`).** `loadStaged` used to
  require every current backup table in the manifest, which would have made every existing backup
  unrestorable as soon as a table was added. `TABLE_SINCE` maps a table to the migration that added
  it; a backup whose `schema_version` is older may omit it and is read as having no rows, while a
  backup at or after that migration must still include it. Every new migration still needs its
  `BACKUP_UPGRADES` entry (`0003_saved_views` is an identity that defaults the table to `[]`).
- **D-102 · The offline page keeps its own single navigation; shell strings are guarded.** The
  prerendered `/offline` page cannot use `AppShell` (no server data, no session, hash routes over
  the snapshot), so it has one `<nav aria-label="Main">` of its own that is laid out as a sidebar
  from 768px and as a fixed bottom bar below. It reuses `Icon` and the shell's tokens and spacing,
  and keeps its link texts and `offline-*` test ids. Because the shell and palette are on almost
  every page, `tests/unit/shell-labels.test.ts` reads the message keys those components use and
  fails when one contains a word the e2e locators look for (D-93); the few pre-existing exceptions
  are listed, with reasons, in that test.
- **D-103 · Type-in tags: names match loosely, several tags mean all, bulk changes are item
  updates.** Forms post a tag as its id or as `new:<name>` (or, without JavaScript, as
  comma-separated `tags_text`); `resolveTags` turns names into ids inside the caller's transaction,
  so an item and the tags made for it are saved together. A name reuses the oldest live tag whose
  name is the same after `normalizeText` (case, accents and punctuation ignored); deleted tags are
  never reused, and only someone with write access can create one (at most 30 per request, names
  up to 80 characters). There is still no unique index on tag names, so two tags made on the
  Categories & tags page can share a name; typing then picks the older one. The items list's tag
  filter is a repeated `tag=` parameter (sorted, at most 20) and an item must have every chosen
  tag, so old single-tag URLs and saved views mean what they did; `GET /api/v1/items?tag=` is
  unchanged. Bulk tagging (at most 500 items, one page of the list) records one ordinary `update`
  history entry per item whose tags actually change, with the tags before and after like the item
  form; a tag both added and removed ends up removed. The bulk bar needs JavaScript (selection is
  client state); the item form and the filter work without it.
- **D-104 · Group rules are a list of conditions, matched all or any.** A rule group stores
  `{mode: 'all' | 'any', conditions: [{field: 'tag' | 'category' | 'name', negate, value}]}` (1–20
  conditions; blanks and exact duplicates are dropped) in the existing `groups.rule` JSON text, so
  there is no migration. The older single-rule shape (`{tag, category, nameContains}`) is still
  read, as "all" of its criteria, so existing groups and backups resolve unchanged; a group is
  rewritten in the new shape when next saved. Every tag and category a condition names, "is not"
  ones included, must be live when the group is saved. Afterwards one in the trash counts as
  absent: "is X" is false and "is not X" is true until it is restored. An item with no category
  meets "category is not C". Kit template lines keep the single `MatchRule`. The form posts
  numbered `rule_kind_<i>` rows (field and "not" in one select) with the value in
  `rule_tag_<i>`, `rule_category_<i>` or `rule_name_<i>`; without JavaScript every row shows all
  three value controls plus one blank row, and the kind picks the value.
- **D-105 · Only consumable items can be used.** `items.consumable` (migration
  `0004_item_consumable`, integer 0/1, default 0) marks things that are used up over time. `useItem`
  refuses other items (400 `validation`, so the API and the Use page agree), the item page shows
  Use only on consumables with stock, and the dashboard's rotate-soon rows link to the item instead
  of its Use page for the others. Kits are never consumable (their contents can be). Existing items
  get a best guess when the migration runs: a non-kit item is consumable when it is batched, has a
  minimum stock or a rotation window, or has been used before; backups made before 0004 get the
  same guess through `BACKUP_UPGRADES`. On a new item, switching to batches ticks the box until it
  is touched. The items list filters on it (`consumable=yes|no`, also in saved views and the CSV,
  which gains a `consumable` column), and `GET /api/v1/items?consumable=1|0`.
- **D-106 · Inspect any item at any time.** The item page's Inspect opens a form that asks which
  check is being done: one of the item's inspection points, or "General check (no schedule)". The
  general check is an ordinary point named "General check" without an interval (so never due),
  created on the first general inspection and found again by that name; a renamed one is not
  reused. `inspections.point_id` stays required, so there is no schema change. A scheduled point
  done early counts as done (`recordInspection` as before: last done moves, next due is computed
  from it). Choosing the point, creating the general one and recording the inspection happen in
  one transaction, and the form is validated first, so a refused form creates nothing.
- **D-107 · Account-wide keys and the /collections/{cid} tree.** An API key is either bound to
  one collection (as before) or account-wide (`api_tokens.collection_id` null, migration
  `0005_account_tokens`, a portable table rebuild because neither Kysely nor SQLite drops NOT
  NULL in place). Either kind is capped by its owner's role in each collection (D-71), and leaving
  a collection closes only that one. Collection endpoints live under
  `/api/v1/collections/{cid}/…`; `GET /collections` lists what a key opens and `/me` says
  whether it is account-wide. A bound key on another `{cid}` is 404. The older paths without
  `{cid}` stay, with the methods they had, for bound keys only (an account-wide key there gets
  400 pointing at the new tree); the OpenAPI document marks them deprecated. Both trees re-export
  the same handlers (`server/api-handlers.ts`), and the document builds both from one table, so
  they cannot drift. Account-wide keys are made and revoked from a session only, like all keys. SvelteKit's own CSRF origin check refused body-less API writes (a `DELETE` from
  curl has no Content-Type, which SvelteKit treats as a form), so it is turned off
  (`csrf.trustedOrigins: ['*']`) and the same check runs in `hooks.server.ts` for every path
  except `/api/v1`, which takes Bearer keys only and never cookies (D-72).
- **D-108 · CSV import.** Items → **Import CSV** (writers) and `POST /collections/{cid}/import`
  (`text/csv` or JSON `{ rows }`, `?dry_run=1`) share one service. Columns are the export's,
  plus `notes` (now also exported) and `expiry` (import only). A row matches by `id` (which
  must exist in the collection) or else by name and place (location path or `in_kit`), ignoring
  case; with no place columns, by name alone. More than one match, or two rows for the same item,
  is an error. Only the columns present change an existing item, and an empty cell in a present
  column clears it. Missing locations (the whole path, as areas), categories and tags are created.
  A kit named in `in_kit` must exist or be created by an earlier row. A batched item's
  `quantity` and `expiry` become its first batch when it is created and are ignored (with a
  note) on update, because batches are edited one by one. Rows that would change nothing are
  "unchanged" and not written, so importing a file twice, or an export straight back, adds no
  history. The page previews first and sends the text back in a hidden field (nothing is stored
  server-side); applying re-plans and refuses if any row has an error, then writes every row in
  one transaction. At most 5,000 rows; the import routes accept bodies up to 5 MB.
- **D-109 · PATCH is partial.** API updates (items, batches, points, locations, categories, tags)
  lay the body's keys over the current values and save through the usual service, so validation
  and history are unchanged and a simple item's quantity survives an update that does not send it.
  Moving an item into a location takes it out of its kit and the other way round. Item create and
  update also take names: `category`, `location` (a path) and `in_kit`; unknown categories
  and locations are created only with `create_missing: true`. DELETE moves to the trash;
  `POST items/{id}/restore` brings an item back.
- **D-110 · A kit is checked against its contents' minimums.** Templates made every kit two
  lists to keep in step (put an item in, then add a line matched by name) and a rename silently
  broke a line. Now every content item with a minimum quantity is checked: below it (counting
  only non-expired stock) the kit is incomplete and the item is listed as short; items without a
  minimum are counted as "not checked". "Set minimums to current counts" on the kit page (and
  `POST /collections/{cid}/items/{id}/minimums`) fills blanks with what each item holds now,
  expired batches included, or replaces them all; items holding nothing are skipped. Minimums
  already feed the shopping list, so a kit's restocking needs no extra wiring. Templates stay,
  optional, for kits built to a standard; "Save contents as template" builds one from a kit
  (refusing names that would match each other). The items list gains a bulk "Move to" a location
  or kit, each move like a single one (history, no kit inside itself), all or nothing.
- **D-111 · Camera capture for attachments (issue #1).** "Take photo" opens an in-app viewfinder
  (getUserMedia in a modal dialog, rear camera preferred) where each shutter press makes a JPEG
  that goes through the usual `prepareUpload` and attachments endpoint, so no server change and
  the chosen Type applies. Shots are queued and uploaded in order while the camera stays open; the
  list refreshes when the queue empties. The camera stops when the dialog closes. Where
  getUserMedia is missing (plain HTTP) or refused, the button becomes a file input with
  `capture="environment"`, which opens the phone's camera app. `capture` sits only on that
  dedicated input, never on "Add photos or files": there it would hide the photo library (#4).
  No phone/desktop detection: a laptop with a webcam gets the viewfinder too, and the file
  picker is unchanged.
- **D-112 · Past inspections and the inspection page (issue #5).** The Inspections page gains a
  Past tab (`?tab=past`, newest first by date performed then by time recorded, keyset-paged).
  `/c/{cid}/inspections/{iid}` shows the inspection in full; the inspect forms redirect there
  with `?saved=1`, which keeps the old "Inspection saved" confirmation. The page still opens when
  the item or point is in the trash (with a note), since a recorded inspection is history; the
  Past list leaves those out, like every other list. Item History `inspect` entries now carry
  `inspection_id` and link to the page. Migration 0006 (and the matching backup upgrade) fills
  the id into older entries: same collection and item, same date, result, notes and recount,
  recorded at most a minute before the entry, preferring the same point name; each inspection is
  linked once, and an entry without such a match stays unlinked.
