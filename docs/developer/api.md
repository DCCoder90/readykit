# REST API

readykit has a JSON API under `/api/v1` to read and change items, batches, inspections, locations,
categories, tags and the shopping list, and to import items in bulk. It is described by an OpenAPI
3.1 document at `/api/v1/openapi.json`.

- [Keys](#keys)
- [Paths](#paths)
- [Endpoints](#endpoints)
- [Writing](#writing)
- [Import](#import)
- [Kit minimums](#kit-minimums)
- [Errors](#errors)
- [OpenAPI document](#openapi-document)
- [Examples](#examples)

## Keys

The API accepts **API keys only**, never browser sessions, so it needs no CSRF protection and a
key's limits always apply (D-72).

Create a key under **Settings › API tokens** while signed in. Each key:

- opens **one collection** or **all of your collections** (account-wide);
- is **read only** (`read`) or **read and write** (`write`);
- can never do more than your role in a collection allows: a viewer's key only reads, and a key
  stops working in a collection you leave (D-71, D-107).

| Your role | `read` key | `write` key                                                        |
| --------- | ---------- | ------------------------------------------------------------------ |
| owner     | read       | read and write                                                     |
| editor    | read       | read and write                                                     |
| viewer    | read       | read only (a viewer cannot create a write key for that collection) |

A key looks like `rk_` followed by 43 characters. It is shown once; only a SHA-256 hash is stored.
Keys are created and revoked from a signed-in session only, never with another key. Owner-only
actions (members, notifiers, collection settings) are not available to keys at all.

Send it as a Bearer token:

```http
Authorization: Bearer rk_REPLACE_WITH_YOUR_KEY
```

A missing or invalid key gets `401` with `WWW-Authenticate: Bearer realm="readykit"`.

## Paths

Collection data lives under `/api/v1/collections/{cid}/…`, where `{cid}` is the collection's id
(the part after `/c/` in the app's URLs, or from `GET /api/v1/collections`).

- An **account-wide** key works in every collection you belong to; `{cid}` picks one. A collection
  you are not a member of is `404`.
- A **collection** key works only in its own collection; any other `{cid}` is `404`.

Two endpoints are about the key itself:

| Method | Path                  | Returns                                                                                                                    |
| ------ | --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/me`          | `user`, `scope`, `account_wide`, `collections` (with your role in each); for a collection key also `collection` and `role` |
| GET    | `/api/v1/collections` | `collections` the key opens, with your role in each                                                                        |

### Older paths

Before account-wide keys (0.6.0), collection endpoints lived directly under `/api/v1` without
`/collections/{cid}`. These paths still work, with the methods they had, **for collection keys
only**; an account-wide key gets `400` pointing at the new tree. They are marked deprecated in the
OpenAPI document. New clients should use `/collections/{cid}/…`.

| Older path                                       | Methods |
| ------------------------------------------------ | ------- |
| `/api/v1/items`                                  | GET     |
| `/api/v1/items/{id}`                             | GET     |
| `/api/v1/items/{id}/batches`                     | POST    |
| `/api/v1/items/{id}/use`                         | POST    |
| `/api/v1/items/{id}/restock`                     | POST    |
| `/api/v1/points/{pid}/inspections`               | POST    |
| `/api/v1/locations`                              | GET     |
| `/api/v1/shopping`                               | GET     |
| `/api/v1/kits`, `/groups`, `/upcoming`, `/stats` | GET     |

## Endpoints

All paths below are relative to `/api/v1/collections/{cid}`. Reading needs any key; everything else
needs a `write` key and the editor or owner role.

### Items

| Method | Path                   | Does                                                                                                                                                                                                                                                       |
| ------ | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/items`               | Items and kits with their current quantity. Query: `q` (search), `location`, `category`, `tag` (ids), `subtree=1` (include locations inside), `status` (`active`, `on_order`, `retired`), `consumable` (`1`/`0`), `kits=1`, `limit` (1–1000, default 200). |
| POST   | `/items`               | Create an item (`201`). Accepts names, see [Names instead of ids](#names-instead-of-ids).                                                                                                                                                                  |
| GET    | `/items/{id}`          | One item with tags, location path, batches, inspection points and, for a kit, its status.                                                                                                                                                                  |
| PATCH  | `/items/{id}`          | Change the fields sent.                                                                                                                                                                                                                                    |
| DELETE | `/items/{id}`          | Move to the trash.                                                                                                                                                                                                                                         |
| POST   | `/items/{id}/restore`  | Bring it back from the trash.                                                                                                                                                                                                                              |
| POST   | `/items/{id}/use`      | Record a use (`201`): `reason` (`trip`, `rotation`, `expired_disposed`, `damaged`, `given_away`, `other`), `note`, and `quantity` for a simple item or `lines: [{ batch_id, quantity }]` for a batched one. Consumable items only (D-105).                 |
| POST   | `/items/{id}/restock`  | Flag or clear "needs restocking": `{ "restock_flag": true, "restock_reason": "…" }` (`restock_flag` must be a boolean, D-89).                                                                                                                              |
| POST   | `/items/{id}/inspect`  | Inspect now (`201`): `point` is one of the item's point ids or `general` (a check without a schedule, D-106), plus the inspection fields below.                                                                                                            |
| POST   | `/items/{id}/minimums` | For a kit: set its contents' minimums to their current counts. See [Kit minimums](#kit-minimums).                                                                                                                                                          |

### Batches

| Method | Path                  | Does                                                 |
| ------ | --------------------- | ---------------------------------------------------- |
| GET    | `/items/{id}/batches` | The item's live batches with their effective expiry. |
| POST   | `/items/{id}/batches` | Add a batch to a batched item (`201`).               |
| PATCH  | `/batches/{bid}`      | Change the fields sent.                              |
| DELETE | `/batches/{bid}`      | Move to the trash.                                   |

### Inspection points and inspections

| Method | Path                        | Does                                                                                                                                                            |
| ------ | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/items/{id}/points`        | The item's inspection points with their next due date.                                                                                                          |
| POST   | `/items/{id}/points`        | Add a point (`201`): `name`, `checklist`, `interval_value` + `interval_unit` (or neither for no schedule), `cap_at_expiry`.                                     |
| PATCH  | `/points/{pid}`             | Change the fields sent.                                                                                                                                         |
| DELETE | `/points/{pid}`             | Move to the trash.                                                                                                                                              |
| GET    | `/points/{pid}/inspections` | The point's inspections, newest first (`limit`, default 50, at most 500).                                                                                       |
| POST   | `/points/{pid}/inspections` | Record an inspection (`201`): `result` (`ok`, `attention`, `failed`), `performed_on`, `notes`, `quantity_counted`. The response has the point's new `next_due`. |

### Barcodes

| Method | Path                          | Does                                                                                                                                                               |
| ------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/items/{id}/barcodes`        | The codes on an item.                                                                                                                                              |
| POST   | `/items/{id}/barcodes`        | Attach a code (`201`): `{ "code": "…", "symbology": "…" }` (`symbology` optional). A code belongs to one live item per collection; a clash returns `409 conflict`. |
| DELETE | `/items/{id}/barcodes/{bcid}` | Remove a code (a hard delete; the change history keeps it).                                                                                                        |
| GET    | `/barcodes/{code}`            | Resolve a scanned code to the live item(s) in the collection carrying it (`{ items: [{ id, name }] }`).                                                            |

### Locations, categories and tags

| Method | Path                               | Does                                                                                           |
| ------ | ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| GET    | `/locations`                       | The location tree.                                                                             |
| POST   | `/locations`                       | Create one (`201`): `name`, `kind` (`area`, `room`, `container`), `parent_id`, `description`.  |
| GET    | `/locations/{lid}`                 | One location.                                                                                  |
| PATCH  | `/locations/{lid}`                 | Change the fields sent.                                                                        |
| DELETE | `/locations/{lid}`                 | Move to the trash; refused (`409 location_not_empty`) while it still holds items or locations. |
| GET    | `/categories`, `/tags`             | All of them.                                                                                   |
| POST   | `/categories`, `/tags`             | Create one (`201`): `name`, `color`.                                                           |
| PATCH  | `/categories/{tid}`, `/tags/{tid}` | Change the fields sent.                                                                        |
| DELETE | `/categories/{tid}`, `/tags/{tid}` | Move to the trash.                                                                             |

### Shopping list and overview

| Method | Path                          | Does                                                                                                                                      |
| ------ | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/shopping`                   | The shopping list (`status`: `open`, `bought` or `dismissed`; default all).                                                               |
| POST   | `/shopping`                   | Add an entry (`201`): `text`, optional `quantity`, `item_id`, `reason`.                                                                   |
| PATCH  | `/shopping/{sid}`             | `{ "status": "bought" }` (or `dismissed`, or `open` again).                                                                               |
| GET    | `/kits`                       | Every kit with its status (`ok`, `due`, `incomplete`, `expired`).                                                                         |
| GET    | `/groups`                     | Every group with its totals, target progress and days of supply.                                                                          |
| POST   | `/groups`                     | Create a group (`201`): `name`, `display_unit`, `membership` (`manual`/`rule`), optional `rule`, `target_amount`, `daily_need`, `pinned`. |
| PATCH  | `/groups/{gid}`               | Change the fields sent (e.g. `target_amount`, `daily_need`, `name`, `display_unit`, `rule`). Zero or negative amounts are rejected.       |
| DELETE | `/groups/{gid}`               | Move a group to the trash.                                                                                                                |
| POST   | `/groups/{gid}/members`       | Add a manual member (`201`): `{ "item_id": "…" }` (rule groups take members from their rule).                                             |
| DELETE | `/groups/{gid}/members/{iid}` | Remove a manual member.                                                                                                                   |
| GET    | `/upcoming`                   | What needs attention: overdue, due soon, expiring, rotate soon, restock, needs first test, kits.                                          |
| GET    | `/stats`                      | Collection metrics. Query: `days` (usage window, default 30), `horizon` (expiry horizon), `include` (comma-separated sections).           |
| POST   | `/import`                     | Bulk create and update items. See [Import](#import).                                                                                      |

The OpenAPI document has the full request and response schemas.

## Writing

### PATCH is partial

`PATCH` changes only the fields in the body; everything else keeps its current value (D-109). The
body's keys are laid over the current record and saved through the same service as the app, so
validation and history are the same. A simple item's quantity survives an update that does not
send it. Moving an item into a location takes it out of its kit, and the other way round. Send
`null` to clear a field.

### DELETE goes to the trash

`DELETE` moves things to the trash and returns `{ "deleted": true }`. Items come back with
`POST /items/{id}/restore` (`{ "restored": true }`); everything else can be restored from the trash
page in the app. Nothing is deleted for good through the API.

### Names instead of ids

Item create and update accept names as well as ids:

| Field      | Instead of       | Value                                                |
| ---------- | ---------------- | ---------------------------------------------------- |
| `category` | `category_id`    | A category name (case-insensitive)                   |
| `location` | `location_id`    | A location path, e.g. `"House / Basement / Shelf 2"` |
| `in_kit`   | `parent_item_id` | A kit's name; it must exist and be unique            |

An unknown category or location is a `400 validation` error unless the body has
`"create_missing": true`, which creates the category, or the whole missing part of the location
path. `null` (or an empty string) clears the field. `tags` is an array of tag ids or `new:<name>`
values; a name reuses an existing tag that matches regardless of case and accents (D-103).

## Import

`POST /collections/{cid}/import` creates and updates many items at once, with the same rules as
**Import CSV** in the app (D-108). Send either:

- `Content-Type: text/csv` and a CSV with the export's columns (`name` is required; `id`, `is_kit`,
  `consumable`, `status`, `tracking`, `quantity`, `unit`, `min_quantity`, `location`, `in_kit`,
  `category`, `tags`, `notes`, `restock_flag`, and the import-only `expiry`), or
- JSON `{ "rows": [ { "name": "…", "location": "…", … } ] }` with the same keys.

Add `?dry_run=1` to get the plan without writing anything. Without it, the import re-plans and
then applies **all rows or none**: if any row has an error, the response is `400 validation` with
one issue per bad line, and nothing is saved.

Matching: a row with `id` updates that item; otherwise it matches by name and place (location path
or `in_kit`), ignoring case, or by name alone when there are no place columns. Only the columns
present change an existing item, and an empty cell clears that field. Missing locations,
categories and tags are created. Rows that would change nothing are `unchanged`, so importing the
same file twice changes nothing. At most 5,000 rows and 5 MB per request.

The response:

```json
{
	"dry_run": true,
	"rows": [
		{
			"line": 2,
			"name": "Water jug",
			"action": "create",
			"item_id": null,
			"changes": [],
			"errors": [],
			"notes": []
		}
	],
	"counts": { "create": 1, "update": 0, "unchanged": 0, "error": 0 },
	"new_locations": ["House / Pantry"],
	"new_categories": ["Water"],
	"new_tags": [],
	"ignored_columns": []
}
```

`line` is the line in the CSV (the header is line 1), or the row's position in the JSON array
(from 1).

## Kit minimums

A kit is complete when each item in it holds at least its minimum quantity (D-110).
`POST /collections/{cid}/items/{id}/minimums` on a kit sets each content item's minimum to what it
holds now (expired batches included); items that hold nothing are skipped.

| Body                  | Effect                                          |
| --------------------- | ----------------------------------------------- |
| `{}`                  | Fill in only the items that have no minimum yet |
| `{ "replace": true }` | Overwrite every minimum                         |

The response is `{ "changed": <number of items changed> }`.

## Errors

Every error is JSON with a stable machine code:

```json
{
	"error": "validation",
	"message": "unknown category",
	"issues": [
		{ "path": "category", "message": "unknown category (send create_missing: true to create it)" }
	]
}
```

`issues` is present only for errors that have them (mostly `validation`).

| Status | `error`                                                          |
| ------ | ---------------------------------------------------------------- |
| 400    | `validation`, `batch_required`, `insufficient_quantity`, `cycle` |
| 401    | `unauthorized` (missing, invalid or revoked key)                 |
| 403    | `forbidden` (the key or your role does not allow it)             |
| 404    | `not_found` (also for collections and records you cannot see)    |
| 409    | `conflict`, `location_not_empty`, `has_trashed_dependents`       |
| 413    | `file_too_large` (body over the route's limit)                   |
| 500    | `internal`                                                       |

## OpenAPI document

`GET /api/v1/openapi.json` returns the OpenAPI 3.1 description of every endpoint, both trees, with
request and response schemas. It needs no key (it describes the API, not data), and its
`info.version` is the readykit version. Load it into any OpenAPI tool, for example Swagger UI or a
client generator.

The document is written by hand in `src/lib/server/openapi.ts`; `tests/unit/openapi.test.ts`
fails if a route or method under `src/routes/api/v1` is missing from it, or documented but absent.

## Examples

```sh
export RK=https://readykit.example.com
export KEY=rk_REPLACE_WITH_YOUR_KEY
export CID=00000000-0000-7000-8000-000000000000

# which collections the key opens
curl -H "Authorization: Bearer $KEY" "$RK/api/v1/collections"

# consumable items in one location and the locations inside it
curl -H "Authorization: Bearer $KEY" \
  "$RK/api/v1/collections/$CID/items?consumable=1&location=<location id>&subtree=1"

# create an item (names instead of ids; create_missing makes the category and location path)
curl -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"name":"Water jug","quantity":4,"unit":"gal","consumable":true,"category":"Water","location":"House / Pantry","create_missing":true}' \
  "$RK/api/v1/collections/$CID/items"

# change only the minimum
curl -X PATCH -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"min_quantity":6}' "$RK/api/v1/collections/$CID/items/<item id>"

# record a use of a simple item
curl -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"reason":"rotation","quantity":1}' "$RK/api/v1/collections/$CID/items/<item id>/use"

# record an inspection
curl -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"result":"ok","notes":"Pressure in the green"}' \
  "$RK/api/v1/collections/$CID/points/<point id>/inspections"

# move to the trash, and back
curl -X DELETE -H "Authorization: Bearer $KEY" "$RK/api/v1/collections/$CID/items/<item id>"
curl -X POST -H "Authorization: Bearer $KEY" "$RK/api/v1/collections/$CID/items/<item id>/restore"

# import a CSV: dry run first, then for real
curl -H "Authorization: Bearer $KEY" -H "Content-Type: text/csv" --data-binary @items.csv \
  "$RK/api/v1/collections/$CID/import?dry_run=1"
curl -H "Authorization: Bearer $KEY" -H "Content-Type: text/csv" --data-binary @items.csv \
  "$RK/api/v1/collections/$CID/import"

# set a kit's minimums from what it holds now
curl -X POST -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -d '{}' \
  "$RK/api/v1/collections/$CID/items/<kit id>/minimums"
```
