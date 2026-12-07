# Notifications

readykit reminds people in two ways: a daily **digest** per collection, sent to a webhook, an ntfy
topic or an Apprise server, and a private **calendar feed** per person. There is no email; readykit
needs no mail server.

- [The scheduler](#the-scheduler)
- [Daily digests](#daily-digests)
- [ntfy](#ntfy)
- [Apprise](#apprise)
- [Webhook](#webhook)
- [Calendar feed](#calendar-feed)

## The scheduler

The scheduler runs inside the readykit process. It is on unless `SCHEDULER_ENABLED=false`, and does
two jobs:

| Job            | When                                                                                       | What                                                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Due-date sweep | At start-up, then daily at `SWEEP_TIME` (default `03:00`) in the server's time zone (`TZ`) | Recomputes inspection due dates as a consistency check (D-36). Due dates are kept current when things change, so the sweep is a safety net, not what makes things overdue. |
| Digests        | Every minute                                                                               | Sends each collection's digest once its digest time has passed today, in the collection's time zone.                                                                       |

Only one run of each job is in flight at a time. If you run more than one readykit instance against
the same PostgreSQL database, each digest is claimed in the database before it is sent, so it goes
out once (D-75). You can also turn the scheduler off on all but one instance.

## Daily digests

The collection **owner** sets digests up under **Collection settings**:

- the **digest time** (in the collection's time zone);
- one or more **notifiers** (webhook, ntfy, Apprise), each with its own **look-ahead window**
  (1 to 365 days, "lead days") and an on/off switch.

A digest lists, for the look-ahead window:

| Section       | Contents                                      |
| ------------- | --------------------------------------------- |
| `overdue`     | Inspections past their due date               |
| `due_soon`    | Inspections due within the window             |
| `expiring`    | Batches expiring within the window            |
| `rotate_soon` | Batches to use up soon (rotation suggestions) |
| `kits`        | Kits that are expired or incomplete           |
| `restock`     | Items that need restocking                    |

Rules (D-75):

- one digest a day per collection, sent after the digest time, and **only when it has something in
  it**;
- a failed send shows on the notifier (last error) and is **not retried** until the next day, so a
  broken receiver is not hammered and nobody gets the same digest twice;
- one failing notifier does not stop the others;
- outgoing requests time out after 10 seconds and do not follow redirects; any response other than
  2xx counts as a failure;
- **Send test** sends the current digest right away, even when it is empty.

Links in digests use `APP_URL` (or `http://localhost:PORT` without it, never the request's `Host`
header). Set `APP_URL`; the admin page and the notifier settings warn when it is missing.

Notifier secrets (webhook signing secret, ntfy token) are stored so readykit can send, but are never
shown again; the history records `•••` instead. URLs are shown with credentials, Apprise keys, ntfy
topics and query strings masked (D-74).

## ntfy

| Field | Value                                                                                               |
| ----- | --------------------------------------------------------------------------------------------------- |
| URL   | The topic URL, e.g. `https://ntfy.sh/readykit-example-topic` or `https://ntfy.example.com/readykit` |
| Token | Optional access token, sent as `Authorization: Bearer …`                                            |

readykit publishes JSON to the server root with the topic from the URL: a title, the digest as
Markdown, a click link to the collection, the tag `warning` (or `white_check_mark` when empty) and
priority 4 when something is overdue, otherwise 3. On the public ntfy.sh server the topic name is
effectively the password, so pick a long random one.

## Apprise

| Field | Value                                                                                                          |
| ----- | -------------------------------------------------------------------------------------------------------------- |
| URL   | An [apprise-api](https://github.com/caronc/apprise-api) notify URL, e.g. `http://apprise:8000/notify/readykit` |
| Tag   | Optional Apprise tag, to send to only some of the key's services                                               |

readykit posts `{ title, body, type, format: "markdown" }`, with `type` `warning` when something is
overdue and `info` otherwise. Apprise then forwards it to whatever services the key is configured
for (email, chat, push, …).

## Webhook

| Field  | Value                     |
| ------ | ------------------------- |
| URL    | Any `http` or `https` URL |
| Secret | Optional signing secret   |

### Request

`POST` with `content-type: application/json`, `user-agent: readykit`, the header
`X-Readykit-Event: digest` (or `test`), and, when a signing secret is set,
`X-Readykit-Signature: sha256=<hex HMAC-SHA256 of the raw body>`.

### Payload

```json
{
	"event": "digest",
	"collection": { "id": "…", "name": "Home" },
	"generated_at": "2026-03-01T13:00:00.000Z",
	"today": "2026-03-01",
	"lead_days": 14,
	"url": "https://readykit.example.com/c/…",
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
		"overdue": [
			{
				"title": "Press test — Smoke alarm",
				"date": "2026-02-27",
				"url": "https://readykit.example.com/c/…/items/…"
			}
		],
		"due_soon": [],
		"expiring": [],
		"rotate_soon": [],
		"kits": [],
		"restock": []
	}
}
```

| Field          | Meaning                                                                                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `event`        | `digest`, or `test` for **Send test**                                                                                                                                                       |
| `collection`   | The collection's id and name                                                                                                                                                                |
| `generated_at` | When the digest was built (UTC, ISO 8601)                                                                                                                                                   |
| `today`        | Today's date in the collection's time zone                                                                                                                                                  |
| `lead_days`    | The notifier's look-ahead window                                                                                                                                                            |
| `url`          | The collection in readykit                                                                                                                                                                  |
| `counts`       | Number of entries in each section                                                                                                                                                           |
| `total`        | Sum of `counts`                                                                                                                                                                             |
| `sections`     | Entries per section: `title`, `url` (the item's page) and, for inspections and batches, `date` (`YYYY-MM-DD`: the due date or expiry date). Entries in `kits` and `restock` have no `date`. |

The section keys are fixed: `overdue`, `due_soon`, `expiring`, `rotate_soon`, `kits`, `restock`.
Titles are human-readable text and may change between versions; use `url` (or the ids in it) to
identify things.

### Verifying the signature

Compute the HMAC over the raw request body, before parsing it, and compare in constant time:

```js
import { createHmac, timingSafeEqual } from 'node:crypto';

export function verify(rawBody, header, secret) {
	const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex');
	const a = Buffer.from(expected);
	const b = Buffer.from(header ?? '');
	return a.length === b.length && timingSafeEqual(a, b);
}
```

## Calendar feed

Each person can subscribe to a private calendar feed (iCal) per collection under **Settings ›
Calendar**. It lists, as all-day events, the inspection due dates and batch expiry dates of the
collection's live, non-retired items (D-73).

- The link looks like `https://readykit.example.com/ical/rk_….ics` and works in any calendar app
  that subscribes to URLs.
- Anyone with the link can read the feed. If it leaks, make a new link; the old one stops working.
- It stops working when its owner leaves the collection. Any problem with a link (unknown, replaced,
  owner gone) answers a plain 404.
- Links in the events use `APP_URL` when it is set.
- The feed is sent with `cache-control: private, no-store`; how often it is refreshed is up to the
  calendar app.
