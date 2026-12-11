<div align="center">

<img src="static/icons/icon.svg" alt="" width="88" height="88">

# readykit

**Self-hosted inventory for emergency supplies: what you have, where it is, when it expires, and
what needs checking.**

[![CI](https://github.com/DCCoder90/readykit/actions/workflows/ci.yml/badge.svg)](https://github.com/DCCoder90/readykit/actions/workflows/ci.yml)
[![Version](https://img.shields.io/github/package-json/v/DCCoder90/readykit?label=version)](https://github.com/DCCoder90/readykit/blob/main/package.json)
[![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/license-CC%20BY--NC--SA%204.0-lightgrey)](LICENSE)

[Features](#features) · [Quick start](#quick-start) · [Documentation](#documentation) ·
[Contributing](#contributing)

<img src="docs/images/desktop-dashboard-light.png" alt="The readykit dashboard: overdue checks, expiring batches, kits needing attention and water readiness" width="900">

</div>

## Why readykit?

General home-inventory apps answer "where is it?". Preparedness supplies raise more questions:
_Is the food still in date? Is the go bag complete? When did someone last test the smoke alarms?
How many days of water do we have?_ readykit tracks batches and expiry dates, kits and what belongs
in them, recurring inspections, use and rotation, and a shopping list that fills itself, for a
household, a cabin or a team. It runs on your own server, and on your phone it keeps working
offline.

<p align="center">
  <img src="docs/images/phone-dashboard.png" alt="Dashboard on a phone" width="220">
  <img src="docs/images/phone-kit.png" alt="A kit on a phone, with all items at their minimum" width="220">
  <img src="docs/images/phone-shopping.png" alt="The shopping list on a phone" width="220">
</p>

## Features

- **Locations and items:** nest locations as deep as you like (house › basement › shelf), each
  with a printable QR label. Items are simple counts or **batches** with their own expiry dates.
  Metric or US units, per person. → [Items](docs/user/items.md), [Locations](docs/user/locations.md)
- **Kits:** a go bag or first-aid box is checked against its contents' minimums, so it shows
  what's short or expired. Set every minimum from today's counts in one click. →
  [Kits](docs/user/kits.md)
- **Inspections:** recurring checks ("press test", "check the pressure gauge") with due dates,
  results, notes, photos, and a history of past inspections you can open and read.
  → [Inspections](docs/user/inspections.md)
- **Use, rotation and restocking:** record what you use, get rotation suggestions before things
  expire, and keep a shopping list that fills itself from minimums. →
  [Using and restocking](docs/user/using-and-restocking.md)
- **Groups and readiness:** add up water, food or fuel across items and see progress toward a
  target and days of supply. → [Groups](docs/user/groups.md)
- **Dashboard and views:** what needs attention, charts, a sortable items table with filters, saved
  views and quick find (`Ctrl K`). → [Dashboard and views](docs/user/dashboard-and-views.md)
- **Bulk work:** CSV import with a preview, CSV export, bulk tagging and moving. →
  [Import and export](docs/user/import-export.md)
- **Barcodes:** scan with the camera or from a photo, with optional
  [Open Food Facts](https://world.openfoodfacts.org) lookup. → [Scanning](docs/user/scanning.md)
- **Reminders:** calendar feed (iCal), webhooks, [ntfy](https://ntfy.sh) or
  [Apprise](https://github.com/caronc/apprise). → [Reminders](docs/user/reminders.md)
- **Works offline:** install it on your phone and browse read-only without a connection. →
  [Phone and offline](docs/user/phone-and-offline.md)
- **Sharing:** owner, editor and viewer roles per collection. → [Sharing](docs/user/sharing.md)
- **For self-hosters:** SQLite or PostgreSQL, local or S3 file storage, single sign-on with any
  OpenID Connect provider, one-file backup and restore across databases, a REST API with OpenAPI.

<p align="center">
  <img src="docs/images/desktop-kit-light.png" alt="A kit with one item below its minimum" width="440">
  <img src="docs/images/desktop-import-light.png" alt="CSV import preview" width="440">
</p>

## Quick start

```sh
docker run -d --name readykit -p 3000:3000 -v readykit-data:/data ghcr.io/dccoder90/readykit:0.7
```

Open <http://localhost:3000>. The first account you create becomes the instance admin. With no
configuration, readykit uses SQLite and keeps everything under `/data`.

For real use, put it behind HTTPS and set `APP_URL` (offline mode and the camera scanner need
HTTPS), and back up regularly. [docker-compose.example.yml](docker-compose.example.yml) shows a
setup with PostgreSQL. Everything else is in the
[installation guide](docs/self-hosting/installation.md).

## Documentation

|                                                |                                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| **[User guide](docs/user/README.md)**          | Getting started, items, kits, inspections, restocking, import/export, phone and offline use |
| **[Self-hosting](docs/self-hosting/)**         | Installation, configuration, storage, single sign-on, backup and restore, notifications     |
| **[REST API](docs/developer/api.md)**          | API keys, endpoints, examples; the live OpenAPI document is at `/api/v1/openapi.json`       |
| **[Developer docs](docs/developer/README.md)** | Architecture, development setup, testing, translations, releasing, design decisions         |

## Built with

[SvelteKit](https://svelte.dev) and Svelte 5 · [Kysely](https://kysely.dev) on SQLite or
PostgreSQL · [Better Auth](https://www.better-auth.com) · [Paraglide](https://inlang.com/m/gerre34r/library-inlang-paraglideJs)
for translations · [Vitest](https://vitest.dev) and [Playwright](https://playwright.dev).

## Contributing

Bug reports, fixes, translations and documentation are welcome. Read
[CONTRIBUTING.md](CONTRIBUTING.md) to get set up, and please report security problems privately as
described in [SECURITY.md](SECURITY.md).

## License

readykit is licensed under
[Creative Commons Attribution-NonCommercial-ShareAlike 4.0](LICENSE) (CC BY-NC-SA 4.0). Anyone may
use, copy, share and modify it, as long as it is not for commercial purposes, readykit is credited,
and modified versions are shared under the same license. Commercial use is not permitted.

---

> **readykit gives inspection prompts, not safety guarantees.** It reminds you to look at things on
> a schedule you choose. It cannot tell whether a fire extinguisher, a medication, a battery or a
> water supply is actually safe to rely on. Follow the manufacturer's instructions and the advice of
> qualified people.

## How readykit was built

readykit was coded by AI with human guidance. A person set the direction, made the design
decisions, reviewed the changes and tested the app in real use; the code, tests and documentation
were written by an AI coding assistant. Every change passes the same automated checks (type checks,
linting, and unit, integration and browser tests on SQLite and PostgreSQL) before it is released.
