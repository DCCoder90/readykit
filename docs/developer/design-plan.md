# readykit — open-source preparedness inventory & inspection app

> Design plan. The "Decisions", "Rules", "Release split" and "Deferred" sections are binding for v0.1–v0.3. Implementation choices made where the plan is silent are recorded in [DECISIONS.md](DECISIONS.md).

## Context

General home-inventory apps (e.g. Homebox) handle "where is it", but they are a poor fit for preparedness gear:

- **Inspections:** don't recur, and there is no date math.
- **Stock:** no batches or units, no kits.
- **Usability:** too many fixed fields, not configurable.

In practice a household's real system ends up spread across a spreadsheet (dates/inspection rules), notes (purpose, grading) and an inventory app, and they drift apart.

**Goal:** a small, purpose-built app for **preppers / disaster preparedness**, to be **open-sourced** so anyone can self-host it. It tracks gear by site and location, batches and expiries, kits and their required contents, recurring inspections, usage/rotation, restock, and documents (photos, manuals, receipts). It keeps working read-only on a phone when the server or the internet is down.

**Explicitly NOT in scope:** readiness scoring/grading. External tools can do that by reading readykit's API.

## Decisions

| Area              | Decision                                                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name              | `readykit` (own repository + container image)                                                                                                                                   |
| Stack             | TypeScript, SvelteKit (adapter-node), Kysely. **SQLite and PostgreSQL from one codebase.** SQLite is the default for self-hosters                                               |
| Usage             | Phone-first, online. **PWA with a read-only offline mode.** When the server is reachable again, the app refreshes its snapshot. No offline edits in v1                          |
| Auth              | **Local accounts by default.** OIDC optional and fully configurable (any provider)                                                                                              |
| Files             | Local disk (default) or any **S3-compatible** store                                                                                                                             |
| Reminders         | Built in: **iCal feed, generic webhooks, ntfy, Apprise**. No n8n dependency                                                                                                     |
| Scoring           | None — external tools read the API                                                                                                                                              |
| Sites             | **Collections** (Homebox-style): separate inventories, each with members; users switch between them. `collection_id` on every domain table from day 1                           |
| Kits              | A kit **is an item that holds items**, with an optional **required-contents template**. An expired item inside a kit marks the kit expired until it is resolved                 |
| Inspections       | Each item has **one or more inspection points**, each with its own notes/checklist and schedule                                                                                 |
| Next due          | **Stored** `next_due` per inspection point, recomputed on every relevant write plus a nightly sweep                                                                             |
| Usage             | "Use" action with a reason. The **batch is always chosen explicitly by the person — no default** (prevents mistakes). Includes a "Rotate soon" list                             |
| Opened shelf life | Manual (no automatic re-dating when opened)                                                                                                                                     |
| Quantities        | Decimal quantities                                                                                                                                                              |
| Units             | User setting: **metric / imperial** display                                                                                                                                     |
| Barcodes          | Phone camera scan → match an item already in the inventory, else look up Open Food Facts to pre-fill a new item                                                                 |
| Price             | Kept (per batch)                                                                                                                                                                |
| Search            | Small search layer per DB behind one interface (SQLite FTS5 / Postgres full-text)                                                                                               |
| Photos            | iPhone HEIC converted **in the browser** before upload                                                                                                                          |
| Safety net        | **Trash bin** (soft delete + restore) and **change history**                                                                                                                    |
| Backup            | **Manual backup/restore in the app:** export everything into one compressed file and import it back                                                                             |
| License           | **None in the first iteration** (all rights reserved by default; revisit before inviting outside users)                                                                         |
| Translations      | English only at launch, but **translation-ready**: all UI text in message catalogs (Paraglide JS), no hard-coded strings. Dates and numbers are formatted with `Intl` by locale |
| Import            | **Backup/restore file only.** No CSV / other-app / spreadsheet import for now — "blank-slate import" is a later follow-up                                                       |
| Releases          | v0.1 core → v0.2 integrations → v0.3 OIDC + public polish (see Release split)                                                                                                   |

## Architecture

```
browser / installed PWA (service worker + IndexedDB snapshot)
   └──HTTPS──> readykit (one Node container, non-root)
                 ├─ Kysely ──> SQLite file (default) | PostgreSQL
                 ├─ Search ──> SqliteFts5Search | PostgresFtsSearch   (one SearchProvider interface)
                 ├─ Storage ─> LocalDisk (default) | S3-compatible
                 ├─ Auth ────> local accounts | OIDC (optional, configurable)
                 ├─ Scheduler (in-process): nightly next_due sweep, daily reminder digest
                 └─ Notifiers ─> webhook (JSON) | ntfy | Apprise (via apprise-api URL) ; iCal feed served read-only
external tools (assistants, scripts) ──Bearer token──> /api/v1
```

- **Dual DB rules:**
  - Kysely migrations use only portable types.
  - Dates are ISO `YYYY-MM-DD` text; timestamps are ISO-8601 UTC text.
  - IDs are UUIDv7 text.
  - No dialect SQL outside the `SearchProvider` implementations.
  - CI runs every test against both DBs.
- **Time:** each collection has a timezone; "due today/overdue" is evaluated in it.
- **Images:** the browser converts HEIC→JPEG and resizes before upload. The server makes thumbnails. Upload size limit is configurable.
- **Config:** env vars only (`DATABASE_URL`, `STORAGE_*`, `OIDC_*`, `APP_URL`, …), all documented. Sensible defaults let `docker run` with a volume just work.

## Data model (v1)

Every domain table carries `collection_id`, `created_at`, `updated_at`, `deleted_at` (soft delete).

| Table                | Key columns                                                                                                                                                                                                                                                                                                                                                                  | Notes                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `users`              | id, email, name, password_hash?, oidc_sub?, unit_system (metric/imperial), is_instance_admin                                                                                                                                                                                                                                                                                 |                                                                  |
| `collections`        | id, name, timezone, default_unit_system                                                                                                                                                                                                                                                                                                                                      | a "site" / inventory (Home, Bug-out location, Vehicle…)          |
| `memberships`        | collection_id, user_id, role (owner/editor/viewer)                                                                                                                                                                                                                                                                                                                           | per-collection access                                            |
| `locations`          | id, parent_id, name, kind (area/room/container), description, label_slug                                                                                                                                                                                                                                                                                                     | tree within a collection. `label_slug` = QR target               |
| `categories`         | id, name, color                                                                                                                                                                                                                                                                                                                                                              | one per item                                                     |
| `tags`               | id, name, color                                                                                                                                                                                                                                                                                                                                                              | many-to-many with items                                          |
| `items`              | id, name, purpose, notes, category_id, location_id **or** parent_item_id (inside a kit), unit (what you count), size_amount + size_unit (contents per unit, optional), tracking (`simple`\|`batched`), quantity (decimal; simple mode), min_quantity, rotate_window_days, status (active/on_order/retired), restock_flag + reason, needs_first_test, is_kit, kit_template_id | batched quantity = sum of batches                                |
| `batches`            | id, item_id, quantity (decimal), acquired_on + precision (day/month/year), printed_expiry, estimated_expiry, opened_on, price, currency, vendor, notes                                                                                                                                                                                                                       | effective expiry = printed ?? estimated                          |
| `kit_templates`      | id, name, description                                                                                                                                                                                                                                                                                                                                                        | e.g. "Kid go bag"                                                |
| `kit_template_lines` | template_id, label, required_qty, match (JSON: tag/category/name-contains)                                                                                                                                                                                                                                                                                                   | e.g. "Flashlight ×1", "First aid kit ×1"                         |
| `inspection_points`  | id, item_id, name, checklist (markdown), interval_value + interval_unit (days/months/years) or none, cap_at_expiry, **next_due (stored)**, last_done_on                                                                                                                                                                                                                      | an item can have many: "charge", "test alarm", "replace battery" |
| `inspections`        | id, point_id, performed_on, performed_by, result (ok/attention/failed), notes, quantity_counted?                                                                                                                                                                                                                                                                             |                                                                  |
| `usage`              | id, item_id, batch_id (**required when batched**), quantity, reason (trip/rotation/expired-disposed/damaged/given-away/other), note, at, user_id                                                                                                                                                                                                                             | the "Use" action                                                 |
| `item_barcodes`      | item_id, code, symbology                                                                                                                                                                                                                                                                                                                                                     | one item can have several barcodes                               |
| `units`              | code, dimension (volume/mass/count/length/energy), to_base, system (metric/imperial/both)                                                                                                                                                                                                                                                                                    | seeded                                                           |
| `groups`             | id, name, description, display_unit, membership (`manual`\|`rule`), rule (JSON), target_amount?, daily_need?                                                                                                                                                                                                                                                                 | totals across separate items (e.g. drinking water gal)           |
| `group_members`      | group_id, item_id                                                                                                                                                                                                                                                                                                                                                            | manual groups                                                    |
| `attachments`        | id, owner_type (item/location/inspection/batch/kit), owner_id, kind (photo/manual/receipt/other), filename, mime, size, sha256, storage_key, caption, is_primary, **available_offline**                                                                                                                                                                                      |                                                                  |
| `shopping_list`      | id, item_id?, text, quantity, reason, source (auto/manual), status (open/bought/dismissed)                                                                                                                                                                                                                                                                                   |                                                                  |
| `history`            | id, entity_type, entity_id, action (create/update/delete/restore/use/inspect/move), before (JSON), after (JSON), user_id, at                                                                                                                                                                                                                                                 | change history across everything                                 |
| `notifiers`          | id, type (webhook/ntfy/apprise), config (JSON), lead_days, enabled                                                                                                                                                                                                                                                                                                           | per collection                                                   |
| `api_tokens`         | id, user_id, collection_id, name, token_hash, scope (read/write), last_used_at                                                                                                                                                                                                                                                                                               | also used for per-user iCal feed URLs                            |

### Rules

- **Next due** (stored on `inspection_points`):
  - `next_due` = `last_done_on + interval`. If never inspected, it's the item's created date (first-inspection catch-up).
  - If `cap_at_expiry`, it is capped at the earliest effective expiry of the item's active batches.
  - Recomputed by one function, `recomputeDue(point)`. That function is called by every write that affects it: recording an inspection, editing a point, and changing or adding a batch or its dates.
  - A nightly sweep re-runs it over everything.
  - Tests assert stored = freshly computed.
  - The item's due date = min over its points. **"Overdue" is never stored**; it is evaluated at read time against the collection's today.
- **Kits:**
  - Kit status is the worst of these:
    - **expired** — any content batch is past its effective expiry and not removed/used/disposed
    - **incomplete** — a template line is unmet, counting only non-expired matching contents
    - **due** — any point due on the kit or its contents
    - **ok**
  - Resolving the problem (replace, remove, or record disposal) clears it.
  - The kit page shows a line-by-line checklist against its template.
- **Use / rotate:**
  - "Use" on a batched item **forces the user to pick the batch(es)**, with no preselection.
  - The batch picker lists batches with expiry and quantity, earliest expiry shown first for information only.
  - Each use writes a `usage` row + history entry and may add a shopping-list row (below min).
  - **Rotate soon** = batches whose effective expiry falls within the item's `rotate_window_days`. Rotating = Use with reason _rotation_, plus an optional "add replacement to shopping list".
- **Groups:**
  - Total = Σ member amount (quantity × size) converted to `display_unit`, shown in the viewer's unit system.
  - Members with a different dimension or no size are listed separately, never mis-added.
  - Optional target → progress; optional daily need → days of supply.
  - Groups never roll up into each other unless explicitly made so (drinking / cooking / cleaning water stay separate).
- **Location rollups:** every location page shows its subtree totals by unit.
- **Shopping list:** auto rows when an item goes below min or `restock_flag` is set; auto-dismissed when stock recovers.
- **Trash:** deletes are soft. The trash page restores or purges, and purge also removes the item's files from storage. A kit's contents are trashed and restored together with it.

## Offline (PWA)

- **Service worker:** caches the app shell. IndexedDB holds a **read-only snapshot** of the user's collections (locations, items, batches, kits, inspection points/due dates, groups, shopping list) and refreshes it on every load or reconnect. Snapshot age is shown ("as of 12/03 14:05").
- **Attachments** marked `available_offline` (e.g. the generator manual) are cached as files, with a storage usage indicator. Everything else is online-only.
- **Offline UI:** browse, search (client-side over the snapshot), and view kits/checklists. Every edit control is disabled with an "offline — read only" banner. No edits are queued in v1.
- **Docs must say to _install_ it** (Add to Home Screen). iOS Safari can evict data of non-installed sites after ~7 days of non-use. HTTPS is required for the service worker.

## Reminders & integrations

- **Daily digest:** in-process scheduler, at a time set per collection. Contents: overdue, due within N days, expiring within N days, rotate soon, kits expired/incomplete, restock.
- **Senders:**
  - **generic webhook** (documented JSON payload)
  - **ntfy** (topic URL + optional token)
  - **Apprise** (POST to an `apprise-api` server URL; Apprise itself is Python, so it is not embedded)
- **iCal:** per-user secret URL `/ical/<token>.ics` listing upcoming inspection points and expiries as all-day events.
- **REST API `/api/v1`** (Bearer tokens, read or write scope, OpenAPI at `/api/v1/openapi.json`):
  - read: items, locations, kits (with status), groups (with totals), shopping list, upcoming,
    `stats` (collection metrics for dashboards: counts, kits by status, readiness, expiries ahead,
    usage, inspections, activity; `?days=30|90|365&horizon=1–365&include=…`; added in v0.4)
  - write: record inspection, use, add batch, flag restock

  This is what external tools (assistants, dashboards, scripts) use. Two session-only (not API)
  endpoints serve the UI: `GET /c/<cid>/items/export.csv` (the items list as CSV) and
  `GET /c/<cid>/search.json` (quick find); see D-97 and D-99.

- **Barcodes:** camera scan (BarcodeDetector API, with a JS fallback library).
  - An existing match in the collection opens the item, with quick Use / Add batch.
  - With no match, an optional Open Food Facts lookup pre-fills name, brand and size into a new item. The lookup is a per-instance setting, because it calls an external service.

## Backup / restore (manual, in-app)

- **Export:** an admin clicks "Backup" and downloads one `.readykit.tar.gz` file containing:
  - `manifest.json` (app version, schema version, created_at, collections)
  - every table as JSON (DB-agnostic, so a SQLite backup can restore into Postgres and vice versa)
  - all attachment files
- **Import:** upload the file, the app validates the manifest/schema version (migrating older backups forward), and shows a summary before applying. v1 restores into an **empty instance** (or replaces everything after a typed confirmation).
- A CI test does backup → restore → compare on both DBs.

## Screens (phone-first; desktop shell since v0.4)

0. **Shell (v0.4):** from 768px a sidebar (grouped sections, pinned pages, saved views, sign out) and a top bar (collection switcher, quick find, Scan, New item, light/dark); below 768px the top bar and a bottom nav (Home, Locations, Items, Shopping, More). Only one navigation is displayed at a time (D-93). **Quick find** (`Ctrl K` / `/`): a command palette over items, barcodes, locations, templates, groups, categories, tags, saved views, actions and pages (D-99).
1. **Dashboard:** KPI tiles (linking to the filtered items list), charts (expiries ahead, kit status, usage over 30/90/365 days, readiness), pinned group tiles; lists for overdue / due soon / expiring / rotate soon / kits needing attention / restock / needs first test. Widgets can be hidden and reordered (D-96).
2. **Location page** (QR target `/l/<slug>`): breadcrumb, photo, contents, subtree totals.
3. **Item page:** badges, batches, inspection points (each with history and "Inspect"), Use, attachments, history.
4. **Kit page:** contents, template checklist (✓/✗ per line), kit status, inspection points.
5. **Inspect flow:** a point's checklist → result → optional recount → photos → save. The new next due is shown.
6. **Use flow:** choose batch(es) (required), quantity, reason, note.
7. **Groups:** totals, progress, days of supply, member breakdown.
8. **Shopping list.**
9. **Scan:** camera scan → match or create.
10. **Items list / search:** a sortable table (cards on phones) with filters (location, category, tag, status, kits, attention), **CSV export** of the same list, and **saved views** (D-97, D-98, D-100).
11. **Trash · History.**
12. **Settings:**
    - collection: members, timezone, units, notifiers, digest time
    - user: unit system, iCal URL, API tokens; **Appearance** (theme, accent, density, sidebar order/pins/hidden pages, start page, saved views)
    - admin: backup/restore, OIDC status, storage status, Open Food Facts toggle
    - kit templates, categories/tags, QR label sheet PDF

## Release split

- **v0.1 (first usable):** collections, locations, items, batches, decimal qty, units + metric/imperial, kits + templates, inspection points + stored due dates, Use/rotate, groups, attachments (local + S3), search, trash + history, shopping list, local auth, PWA read-only offline, manual backup/restore, translation-ready UI.
- **v0.2:** reminders (iCal, webhook, ntfy, Apprise), barcode scan + Open Food Facts, QR label sheets, REST API + tokens (external-tool integration starts here).
- **v0.3:** OIDC, polish/docs for public release.
- **v0.4:** UI overhaul: desktop shell with sidebar, themes and per-user appearance, dashboard charts and widgets, items table with attention filters and CSV export, quick find, saved views, `GET /api/v1/stats`.

## Deferred (follow-ups)

- **Household profile + scenario coverage:** people/pets, multiple measures per item (calories, servings, fuel hours), 72h / 2wk / 30d coverage.
- **Privacy controls:** per-item/location visibility, restricted items, encryption at rest for files.
- **Wishlist / planned purchases:** priority + estimated cost.
- **Task assignment:** who inspects what.
- **Offline edits** (queued and synced later).
- **Cross-collection views** (e.g. everything due across all sites).
- **Storage-climate warnings** (location climate vs item needs).
- **Automatic opened-shelf-life re-dating:** decided manual.
- **License** (before inviting outside users).
- **Blank-slate import:** CSV with column mapping, plus importers for other inventory apps and spreadsheets.
- **Additional languages:** beyond English; the catalogs are ready.

## Repo layout

```
src/lib/server/db/        kysely.ts (dialect factory), schema.ts, migrations/
src/lib/server/search/    index.ts (SearchProvider), sqlite-fts5.ts, postgres-fts.ts
src/lib/server/storage/   index.ts, local.ts, s3.ts
src/lib/server/services/  due.ts (recomputeDue + sweep), kits.ts, usage.ts, groups.ts, units.ts, shopping.ts, history.ts, backup.ts
src/lib/server/notify/    scheduler.ts, digest.ts, webhook.ts, ntfy.ts, apprise.ts, ical.ts
src/lib/server/auth/      local + oidc
src/service-worker.ts     PWA shell + snapshot
src/routes/               app pages, api/v1/, l/[slug] (QR), ical/[token]
messages/                 en.json (Paraglide message catalog)
tests/                    vitest (due math, kits, groups/units, backup round-trip) + Playwright; CI matrix sqlite|postgres
Dockerfile (multi-arch amd64/arm64), docker-compose.example.yml, .github/workflows/{ci,release}.yml, README.md
```

## Phases

1. **Skeleton:** repo, SvelteKit + Kysely dual-dialect, migrations, Paraglide i18n wiring (plus a lint check that fails on hard-coded UI strings), CI matrix (both DBs) green, multi-arch Dockerfile.
2. **Core:** collections/memberships, local auth, locations, items, batches, units + metric/imperial, categories/tags, attachments (local + S3, HEIC conversion), search layer, trash + history.
3. **Inspections:** points, inspect flow, stored next_due + sweep + consistency tests, dashboard.
4. **Kits + usage:** kit items, templates, kit status rules; Use/rotate with explicit batch choice; shopping list.
5. **Groups:** totals, unit conversion, rollups.
6. **PWA offline:** snapshot, offline attachments, read-only mode.
7. **Backup/restore:** export/import with round-trip tests.
8. **Integrations:** reminders (iCal, webhook, ntfy, Apprise), barcode + Open Food Facts, QR labels, REST API + tokens, OIDC.
9. **First deployment**, then data entry, then verification on a phone. Cutover from any previous spreadsheet/inventory tools.

**Verification:**

- Due-date fixtures from real rows (Peak Refuel never inspected → due on its created date; power banks 3-mo cap).
- Kit fixtures: go bag with an expired bar → kit expired; missing flashlight → incomplete.
- Use without a chosen batch → rejected.
- Backup → restore across SQLite ↔ Postgres.
- Offline: kill the server and confirm the installed PWA still browses.
