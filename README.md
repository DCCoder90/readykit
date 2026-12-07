# readykit

Self-hosted preparedness inventory and inspection app. Keep track of gear by site and location,
batches and their expiry dates, kits and what belongs in them, recurring inspections, usage and
rotation, restocking, and the documents that go with it all. On your phone it also works read-only
offline.

> **readykit gives inspection prompts, not safety guarantees.** It reminds you to look at things
> on a schedule you choose. It cannot tell whether a fire extinguisher, a medication, a battery or a
> water supply is actually safe to rely on. Follow the manufacturer's instructions and the advice of
> qualified people.

- **Collections** for a household, a cabin or a team, with owner / editor / viewer members.
- **Locations** nested as deep as you like (site › room › shelf › bin), each with a QR label.
- **Items**, either simple (a count) or batched (lots with their own expiry and quantity). Sizes and
  units can be metric or US customary, per person.
- **Kits** (a go-bag, a first-aid box): each item's minimum is the kit's checklist (set them all
  from today's counts in one click), with optional reusable templates for kits you build to a
  standard, and a status of complete, incomplete or expired. Move many items into a kit at once.
- **Inspections**: recurring checks on items ("press test", "check pressure gauge") with due dates
  and history. **Inspect** on any item records a check at any time: one of its scheduled checks
  (done early, it counts as done) or a general check without a schedule.
- **Use, rotation and restock**: mark items **Consumable** (food, water, batteries, fuel) to
  record what you use, get rotation suggestions before things expire, and keep a shopping list
  that fills itself. Tools and gear that are not consumable have no Use button.
- **Items list** as a sortable table (name, quantity, next due, expiry, location, last change) with
  filters for what needs attention (overdue, due soon, expiring, expired, to restock), and
  **CSV export** of exactly what the list shows (opens in any spreadsheet app). Save any filtered
  list as a **view** in the sidebar.
- **Dashboard** with charts (expiries ahead, kit status, usage over 30/90/365 days, readiness) and
  widgets you can hide and reorder.
- **Quick find** (`Ctrl K`) for items, barcodes, places and pages.
- **Appearance:** light, dark or system theme, an accent colour, compact or comfortable density,
  and your own sidebar order, pinned pages and start page.
- **Groups** add up the same kind of thing across items ("drinking water: 84 L"), either picked
  by hand or by rule: several conditions on tags, category and name, each "is" or "is not",
  where items must meet all or any of them.
- **Reminders** by calendar feed (iCal), webhook, [ntfy](https://ntfy.sh) or
  [Apprise](https://github.com/caronc/apprise).
- **Barcodes**: scan with the phone camera or from a photo; an optional product lookup on
  [Open Food Facts](https://world.openfoodfacts.org) fills in new items.
- **CSV import** to add or update many items at once, with a preview before anything is saved.
- **REST API** to read and change items, batches, checks, locations, categories, tags and the
  shopping list, with keys for one collection or all of yours, documented with OpenAPI.
- **Single sign-on** with any OpenID Connect provider (optional).
- **Backup and restore** of everything (data and files) as one file, across SQLite and PostgreSQL
  in either direction.
- English UI, ready for translation. Accessible, with a sidebar layout on desktop and a bottom bar on
  phones.

## Quick start

```sh
docker run -d --name readykit -p 3000:3000 -v readykit-data:/data readykit
```

Open http://localhost:3000. The first account you create becomes the instance admin. With no
configuration, readykit uses SQLite and keeps files under `/data`, so the one volume holds
everything.

For anything beyond trying it out:

- Put it behind HTTPS and set `APP_URL` to the public address. Offline mode and the camera
  scanner need HTTPS.
- Back up regularly (see below).
- [docker-compose.example.yml](docker-compose.example.yml) shows a setup with PostgreSQL.

### Building the image

```sh
docker build -t readykit .
# multi-arch, no QEMU needed (native modules are prebuilt):
docker buildx build --platform linux/amd64,linux/arm64 -t readykit .
```

The image runs as the unprivileged `node` user and listens on port 3000. Its health check calls
`GET /healthz`.

### Running from source

Node.js 22.17 or newer.

```sh
npm ci
npm run build
npm start            # http://localhost:3000, data in ./data
```

## Configuration

Everything is set with environment variables. All of them are optional.

### General

| Variable            | Default                      | Meaning                                                                                                                                                                    |
| ------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_URL`           | `http://localhost:$PORT`     | Public URL, e.g. `https://ready.example.com`. Used for links in reminders and QR labels, for the SSO redirect URI and for request-origin checks. **Set it in production.** |
| `PORT`              | `3000`                       | HTTP port.                                                                                                                                                                 |
| `HOST`              | `0.0.0.0`                    | Address to listen on.                                                                                                                                                      |
| `DATA_DIR`          | `/data` (image), `./data`    | Where the SQLite database, local files, the generated auth secret and restore uploads live.                                                                                |
| `DATABASE_URL`      | `file:$DATA_DIR/readykit.db` | `file:/path/to.db` for SQLite, or `postgres://user:pass@host:5432/db` for PostgreSQL (tested with 16).                                                                     |
| `AUTH_SECRET`       | generated                    | Signs sessions (at least 16 characters). If unset, a random one is created on first start and kept in `$DATA_DIR/auth-secret`. Changing it signs everyone out.             |
| `UPLOAD_MAX_MB`     | `25`                         | Largest attachment (photo, PDF) accepted.                                                                                                                                  |
| `RESTORE_MAX_MB`    | `4096`                       | Largest backup file accepted for restore.                                                                                                                                  |
| `SCHEDULER_ENABLED` | `true`                       | Runs the daily sweep (expiries, kit status, shopping list) and sends reminder digests. Digests are claimed in the database, so two instances never both send one.          |
| `SWEEP_TIME`        | `03:00`                      | Server-local time of the daily sweep (`HH:MM`).                                                                                                                            |
| `LOG_LEVEL`         | `info`                       | `debug`, `info`, `warn` or `error`.                                                                                                                                        |
| `BODY_SIZE_LIMIT`   | unlimited                    | Optional outer cap on request bodies (adapter-node). readykit already limits each route itself.                                                                            |

Without `APP_URL`, readykit answers on whatever address you open it at, over plain HTTP, or
over HTTPS when a proxy in front sends `X-Forwarded-Proto: https`.

### File storage

| Variable                       | Default             | Meaning                                                                        |
| ------------------------------ | ------------------- | ------------------------------------------------------------------------------ |
| `STORAGE_DRIVER`               | `local`             | `local` (files on disk) or `s3` (any S3-compatible service).                   |
| `STORAGE_LOCAL_DIR`            | `$DATA_DIR/files`   | Directory for `local`.                                                         |
| `STORAGE_S3_BUCKET`            | —                   | Bucket (required for `s3`).                                                    |
| `STORAGE_S3_ENDPOINT`          | AWS                 | Endpoint URL for MinIO, Garage, Ceph, R2, …                                    |
| `STORAGE_S3_REGION`            | `us-east-1`         | Region.                                                                        |
| `STORAGE_S3_ACCESS_KEY_ID`     | SDK default chain   | Access key.                                                                    |
| `STORAGE_S3_SECRET_ACCESS_KEY` | SDK default chain   | Secret key.                                                                    |
| `STORAGE_S3_FORCE_PATH_STYLE`  | on with an endpoint | Path-style URLs (`https://host/bucket/key`), which most non-AWS services need. |
| `STORAGE_S3_PREFIX`            | empty               | Key prefix, to share a bucket.                                                 |

The admin page shows whether storage is reachable.

### Single sign-on (OpenID Connect)

Set the first three to turn it on; `APP_URL` must be set too. Local accounts keep working unless
you turn them off.

| Variable                   | Default                | Meaning                                                                                                                                                                                                     |
| -------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OIDC_ISSUER`              | —                      | Issuer URL. readykit reads `<issuer>/.well-known/openid-configuration`.                                                                                                                                     |
| `OIDC_CLIENT_ID`           | —                      | Client id.                                                                                                                                                                                                  |
| `OIDC_CLIENT_SECRET`       | —                      | Client secret (confidential client).                                                                                                                                                                        |
| `OIDC_SCOPES`              | `openid profile email` | Scopes to ask for (space or comma separated). Add the scope that releases your required claim, e.g. `groups`.                                                                                               |
| `OIDC_PROVIDER_NAME`       | `SSO`                  | Button text: "Sign in with …".                                                                                                                                                                              |
| `OIDC_REQUIRED_CLAIM`      | —                      | Only let people in whose ID token has this claim … (exact claim name, e.g. `groups` or `https://example.com/roles`).                                                                                        |
| `OIDC_REQUIRED_VALUE`      | —                      | … with this value (in a list, or as the whole string). Set both or neither. It is checked at every sign-in.                                                                                                 |
| `OIDC_AUTO_REGISTER`       | `true`                 | Create an account the first time someone signs in with the provider, even while local registration is closed. With `false`, only people whose readykit account is already connected to the provider get in. |
| `OIDC_DISABLE_LOCAL_LOGIN` | `false`                | Turn off passwords: sign-in, registration and password changes go through the provider only. Needs `OIDC_AUTO_REGISTER` on.                                                                                 |

Register this redirect URI at the provider (the admin page shows it too):

```
<APP_URL>/api/auth/callback/oidc
```

ID tokens are verified against the provider's signing keys, with PKCE and a nonce. The first person
to sign in on a new instance becomes the instance admin, whether with a password or with SSO.

A provider identity is never attached to an existing local account just because the email matches.
readykit does not verify email addresses, so whoever registered that local account might not own
the address. If you already have a local account, sign in with your password and choose **Settings
› Single sign-on › Connect**. After that, either way of signing in works.

The required claim is read from the ID token (or from the userinfo response when the ID token
carries no email). Most providers need a scope or a mapping to put groups into the ID token.

### Barcodes

| Variable              | Default                           | Meaning                                                          |
| --------------------- | --------------------------------- | ---------------------------------------------------------------- |
| `OPEN_FOOD_FACTS_URL` | `https://world.openfoodfacts.org` | Product lookup service, e.g. a mirror. Only used when turned on. |

The lookup is **off** until the instance admin turns it on (Admin › "Look up barcodes on Open Food
Facts"). When it is on, readykit sends only the scanned code, only for product codes (8 to 14
digits), and only when no item in the collection already has that code. The request names readykit
and its version, nothing about your instance.

The barcode reader runs in the browser. It uses the built-in `BarcodeDetector` where there is one,
otherwise a WebAssembly decoder that readykit serves itself, so nothing is loaded from a CDN.
Reading from a photo works without camera permission.

## Backup and restore

**Admin › Download backup** gives you one `.tar.gz` with every collection, account, setting,
history entry and attached file. It works the same on SQLite and PostgreSQL, and a backup restores
onto either. Keep backups somewhere other than the server.

To restore, go to **Admin › Restore a backup** and upload the file. readykit unpacks and checks it,
then shows a summary; nothing changes until you confirm. If the instance already has data, you type
`REPLACE`, and everything on the instance is replaced by the backup. Everyone is then signed out and
signs in with the accounts from the backup.

To move to a new server or database, install readykit there, create the first account, and restore.
A fresh instance with no collections restores without the typed confirmation.

You can also copy the data yourself while readykit is stopped:

- SQLite: the `/data` volume (database and files).
- PostgreSQL: `pg_dump`, plus the file storage (`/data/files` or the S3 bucket).

## Install it on your phone (offline mode)

readykit is a Progressive Web App. Install it, and the inventory of your collections stays readable
without a connection: locations, items, batches, kits, due inspections and attached documents. It
cannot change anything while offline, and it refreshes whenever you open it online.

- **Android (Chrome):** menu › _Install app_ (or _Add to Home screen_).
- **iPhone / iPad (Safari):** Share › _Add to Home Screen_, then always open it from that icon.
  **Installing matters on iOS:** Safari can delete the saved data of websites you have not used for
  about seven days, but it keeps the data of apps added to the Home Screen.
- **Desktop (Chrome, Edge):** the install icon in the address bar.

Offline mode needs HTTPS (or `localhost`); with an untrusted certificate the service worker does not
start.

## Reminders

Each collection can send a daily digest of overdue and soon-due inspections, expiring batches,
rotation suggestions, kit problems and restock needs. The collection owner sets it up under
**Collection settings**: the digest time, and one or more notifiers (webhook, ntfy, Apprise). Each
notifier has its own look-ahead window. _Send test_ sends the current digest right away.

A digest is sent once a day after the digest time, in the collection's time zone, and only when
there is something in it. A failed send shows on the notifier and is not retried until the next
day. Notifier secrets are stored so readykit can send, but they are never shown again.

Each person can also subscribe to a private **calendar feed** (Settings › Calendar), one per
collection. It lists inspection due dates and expiry dates. Anyone with the link can read the feed,
so make a new link if it leaks (the old one stops working).

### Webhook payload

`POST` with `content-type: application/json`, the header `X-Readykit-Event: digest` (or `test`),
and, when a signing secret is set, `X-Readykit-Signature: sha256=<hex HMAC-SHA256 of the raw body>`.

```json
{
	"event": "digest",
	"collection": { "id": "…", "name": "Home" },
	"generated_at": "2026-03-01T13:00:00.000Z",
	"today": "2026-03-01",
	"lead_days": 14,
	"url": "https://ready.example.com/c/…",
	"counts": {
		"overdue": 1,
		"due_soon": 0,
		"expiring": 0,
		"rotate_soon": 0,
		"kits": 0,
		"restock": 0
	},
	"total": 1,
	"sections": {
		"overdue": [{ "title": "Press test — Smoke alarm", "date": "2026-02-27", "url": "https://…" }],
		"due_soon": [],
		"expiring": [],
		"rotate_soon": [],
		"kits": [],
		"restock": []
	}
}
```

ntfy and Apprise get a short Markdown version of the same digest.

## Using readykit

- **Layout.** On a computer (768 px and wider) the sidebar lists every page, grouped into Inventory,
  Plan, Organize and Account; the top bar has quick find, Scan, New item and the light/dark switch.
  On a phone the same pages are in the bottom bar (Home, Locations, Items, Shopping) and under
  **More**.
- **Dashboard.** Tiles for what needs attention link straight to the filtered items list. Charts
  show expiries in the coming weeks, kit status, usage and group readiness; each chart has its
  numbers as a table underneath. **Customize** hides or reorders widgets.
- **Items list.** Sort by any column header, filter by location, category, tag, status, kits or
  what needs attention, then **Export CSV** to download exactly that list. Values that a
  spreadsheet would run as a formula are escaped. **Save view** keeps the current filters and sort
  in the sidebar's **Views** group (they are yours alone, per collection).
- **CSV import.** **Import CSV** on the items list takes a file (or pasted text) with the export's
  columns; only `name` is required. **Download a template** for a starting file. A row that
  matches an item, by `id` or by name and location, updates it (only the columns in the file
  change); other rows create items, and missing locations (a path like `House / Basement`),
  categories and tags are created. The preview shows what each row will do, and nothing is saved
  until you press **Import**; a row with an error blocks the whole import. `in_kit` puts an item
  inside a kit, and for a batched item `quantity` plus `expiry` (YYYY-MM-DD) become its first
  batch. Importing the same file again changes nothing.
- **Tags.** Type in the item form's **Tags** field: suggestions appear as you type, Enter or a
  comma adds one, and a name that does not exist yet becomes a new tag when you save (names match
  regardless of case and accents, so "cafe" reuses "Café"). Choosing several tags in the items
  list's filter shows only items that have all of them. Tick rows in the list to add or remove
  tags on many items at once (**Change tags**).
- **Quick find.** `Ctrl K`, `/`, the **Quick find** box in the top bar, or the search icon on a phone. See [Keyboard shortcuts](#keyboard-shortcuts).
- **Appearance** (**Settings › Appearance**): theme, accent colour (presets or any colour, with text
  contrast picked for you), density (compact applies on wider screens only, so touch targets stay
  large on phones), which pages the sidebar pins, hides or orders first, your start page (the
  dashboard, most list pages or a saved view), and the names and order of your saved views. The offline
  view uses the appearance of the last person who signed in on that device.

## Keyboard shortcuts

| Keys                      | What it does                                                  |
| ------------------------- | ------------------------------------------------------------- |
| `Ctrl K` (`⌘ K` on a Mac) | Open quick find (also `/` when you are not typing in a field) |
| `↑` `↓`, `Home` `End`     | Move through the results                                      |
| `Enter`                   | Open the highlighted result or run the action                 |
| `Ctrl Enter`              | Show every matching item on the items list                    |
| `Esc`                     | Close quick find                                              |

Quick find looks through items and kits (an exact barcode comes first), locations, kit
templates, groups, categories and tags, and jumps to any page or action (new item, new location,
scan, shopping, light/dark). On a phone, the search icon in the header opens it. Without
JavaScript the same buttons lead to the items list.

## REST API

Create a key under **Settings › API tokens**. A key opens **one collection** or **all of your
collections**, is either **read only** or **read and write**, and can never do more than your role
in a collection allows. It is shown once; only a hash is stored.

```sh
# which collections the key opens
curl -H "Authorization: Bearer rk_…" https://ready.example.com/api/v1/collections
# create an item (names instead of ids; create_missing makes the category and location path)
curl -H "Authorization: Bearer rk_…" -H "Content-Type: application/json" \
  -d '{"name":"Water jug","quantity":4,"unit":"gal","consumable":true,"category":"Water","location":"House / Pantry","create_missing":true}' \
  https://ready.example.com/api/v1/collections/<cid>/items
# import a CSV (dry run first)
curl -H "Authorization: Bearer rk_…" -H "Content-Type: text/csv" --data-binary @items.csv \
  "https://ready.example.com/api/v1/collections/<cid>/import?dry_run=1"
```

The OpenAPI 3.1 description is at `/api/v1/openapi.json`. Under `/collections/{cid}`:
`items` (list with filters, create), `items/{id}` (get, PATCH, DELETE to the trash),
`items/{id}/restore`, `use`, `restock`, `inspect`, `batches` and `points`;
`batches/{id}` and `points/{id}` (PATCH, DELETE), `points/{id}/inspections`; `locations`,
`categories` and `tags` with their `/{id}`; `shopping` and `shopping/{id}`; `kits`,
`groups`, `upcoming`, `stats` and `import`. PATCH changes only the fields sent. A key for one
collection also works on the older paths without `/collections/{cid}`. Errors are JSON:
`{ "error": "<code>", "message": "…" }`. The API accepts keys only, not browser sessions.

## QR labels

**More › QR labels** makes a PDF sheet (Letter or A4, 10 labels per page) for the locations you
pick, and each location page links to its own label. Scanning a label opens that location for
members of the collection; for anyone else it leads nowhere. Labels use the standard PDF fonts,
which cover Latin scripts only; other characters print as `?`.

## Development

```sh
npm ci
npm run dev                   # http://localhost:5173
npm run gate                  # all of the following
npm run check                 # svelte-check + strict TypeScript
npm run lint                  # Prettier, ESLint, untranslated-text check
npm run test:coverage         # unit + integration on SQLite and PostgreSQL
npm run test:e2e              # Playwright on both databases
```

Tests start a throwaway PostgreSQL and S3 service with Docker (`tests/docker-compose.yml`). Set
`KEEP_TEST_SERVICES=1` to keep them running between runs.

UI text lives in `messages/en.json` (Paraglide). To add a language, add `messages/<locale>.json` and
list the locale in `project.inlang/settings.json`.

Design and decisions: [docs/PLAN.md](docs/PLAN.md), [docs/DECISIONS.md](docs/DECISIONS.md).
