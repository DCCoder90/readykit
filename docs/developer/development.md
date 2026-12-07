# Development

- [Prerequisites](#prerequisites)
- [Getting started](#getting-started)
- [npm scripts](#npm-scripts)
- [The gate](#the-gate)
- [Test services](#test-services)
- [Conventions](#conventions)
- [Changing the database schema](#changing-the-database-schema)
- [Recording decisions](#recording-decisions)

## Prerequisites

| Tool                    | Version                                      | Why                                                                                     |
| ----------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Node.js                 | 22.17 or newer (`engines` in `package.json`) | SvelteKit 3 needs it. CI and the Docker image use Node 22.                              |
| npm                     | the one that comes with Node                 | `package-lock.json` is committed; use `npm ci`.                                         |
| Docker                  | with Compose v2                              | Vitest starts a throwaway PostgreSQL 16 and an S3-compatible server (RustFS) for tests. |
| Chromium for Playwright | `npx playwright install chromium`            | End-to-end tests.                                                                       |

## Getting started

```sh
npm ci
npm run dev                   # http://localhost:5173
```

The dev server uses SQLite in `./data` and local files in `./data/files` (the same defaults as
production, see [Configuration](../self-hosting/configuration.md)); set environment variables in
your shell to try PostgreSQL, S3 or SSO. The first account you create becomes the instance admin.
`npm run dev` does not go through `server.js`, so `APP_URL` is not mapped to `ORIGIN` there; you
rarely need it in development.

Paraglide compiles `messages/` into `src/lib/paraglide/` (git-ignored) through its Vite plugin;
`npm run check` and `npm run i18n:compile` also compile it.

## npm scripts

| Script                    | What it does                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`             | Vite dev server with hot reload.                                                                                                      |
| `npm run build`           | Production build into `build/` (also prerenders `/offline` and builds the service worker).                                            |
| `npm run preview`         | Vite preview of the build.                                                                                                            |
| `npm start`               | `node server.js`: the production server from `build/`, as in the image.                                                               |
| `npm run check`           | Compiles messages, `svelte-kit sync`, `svelte-check` with `--fail-on-warnings` (strict TypeScript), and `tsc` for the service worker. |
| `npm run lint`            | `prettier --check .`, `eslint . --max-warnings 0`, and `scripts/check-i18n.js src` (no hard-coded UI text).                           |
| `npm run format`          | `prettier --write .`                                                                                                                  |
| `npm test`                | All Vitest projects (unit, int-sqlite, int-postgres).                                                                                 |
| `npm run test:unit`       | Unit tests only.                                                                                                                      |
| `npm run test:sqlite`     | Unit + integration on SQLite.                                                                                                         |
| `npm run test:postgres`   | Unit + integration on PostgreSQL.                                                                                                     |
| `npm run test:coverage`   | All Vitest projects with V8 coverage and thresholds.                                                                                  |
| `npm run coverage:report` | Prints line coverage for the areas with a requirement (services, notify).                                                             |
| `npm run test:e2e`        | Playwright against the production build, on both databases. Run `npm run build` first.                                                |
| `npm run gate`            | Everything below, in order.                                                                                                           |
| `npm run i18n:compile`    | Compiles the message catalog.                                                                                                         |

## The gate

`npm run gate` is the bar every change has to clear before it is committed:

```sh
npm run check && npm run lint && npm run test:coverage && npm run build && npm run test:e2e
```

1. **check**: type errors and Svelte warnings fail it.
2. **lint**: formatting, ESLint (type-checked rules, zero warnings) and the untranslated-text check.
3. **test:coverage**: unit and integration tests on SQLite and PostgreSQL, with coverage
   thresholds (85 % of lines in `services/` and `notify/`).
4. **build**: the production build.
5. **test:e2e**: Playwright on the build, phone and desktop layouts, both databases.

CI (`.github/workflows/ci.yml`) runs the same steps on every push to `main` and every pull request,
split into a matrix over `sqlite` and `postgres`, with the test services provided by GitHub
Actions (`TEST_SERVICES=external`).

## Test services

`tests/docker-compose.yml` defines the throwaway services, bound to 127.0.0.1 and kept in tmpfs:

| Service  | Image                 | Port  | Credentials                    |
| -------- | --------------------- | ----- | ------------------------------ |
| postgres | `postgres:16`         | 55432 | `readykit` / `readykit`        |
| s3       | `rustfs/rustfs:1.0.7` | 59000 | `readykit` / `readykit-secret` |

Vitest's global setup (`tests/global-setup.ts`) starts them with `docker compose up -d --wait`,
waits until both answer, and removes them after the run. The e2e server script starts them too
when it needs PostgreSQL. Variables:

| Variable                 | Effect                                                                                              |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| `KEEP_TEST_SERVICES=1`   | Leave the containers running after a run (much faster when iterating).                              |
| `TEST_SERVICES=external` | Do not use Docker at all; the services are provided elsewhere (CI).                                 |
| `TEST_PG_URL`            | Admin URL of the test PostgreSQL (default `postgres://readykit:readykit@127.0.0.1:55432/readykit`). |
| `TEST_S3_ENDPOINT`       | Endpoint of the test S3 server (default `http://127.0.0.1:59000`).                                  |

To stop kept services: `docker compose -f tests/docker-compose.yml down -v`.

MinIO is not used because it no longer publishes public images (D-13).

## Conventions

- **Formatting.** Prettier with tabs, single quotes, no trailing commas, width 100, and
  `prettier-plugin-svelte` (`prettier.config.js`). Run `npm run format`.
- **Linting.** ESLint flat config with `typescript-eslint` type-checked rules and
  `eslint-plugin-svelte`; `any` is an error, unused variables may start with `_`. Disable a rule only
  on one line, with a reason after `--`.
- **Svelte 5 runes** everywhere: the compiler forces runes mode for the project's own files
  (`vite.config.ts`). Use `$state`, `$derived`, `$props`, `$effect`, not stores or `export let`.
- **Imports.** `#lib/*` with an explicit `.ts` extension for TypeScript modules (D-02). Server-only
  code lives under `src/lib/server/`.
- **No hard-coded UI text.** Every user-visible string comes from `messages/en.json` via
  `m.key()`; `scripts/check-i18n.js` fails the lint otherwise. See [Translations](i18n.md).
- **Services first.** Business rules go in `src/lib/server/services/`, take `(svc, access, …)`,
  validate with zod, check access with `assertRead`/`assertWrite`/`assertOwner`, wrap writes in
  `tx()`, record history and call `afterStockChange` where stock or dates change. Routes stay thin.
  See [Architecture](architecture.md#services-layer).
- **Both databases.** No dialect-specific SQL outside `src/lib/server/search/`; portable types
  only. An integration test that passes on SQLite must also pass on PostgreSQL.
- **Progressive enhancement.** Forms are real forms that work before hydration and, where
  possible, without JavaScript (D-29).
- **Plain links.** readykit is always served from the root of its origin, so links are plain
  `href`s (D-19).
- **Comments** say why, and cite the decision that a rule comes from (`(D-107)`).

## Changing the database schema

1. Add `src/lib/server/db/migrations/NNNN_name.ts` with an `up(db)` using portable types only, and
   append it to `migrations/index.ts`. Never edit or reorder an existing migration.
2. Update the table types in `src/lib/server/db/schema.ts`.
3. Add a `BACKUP_UPGRADES` entry in `src/lib/server/services/backup.ts` (an identity if no backed-up
   table changes), plus `TABLE_SINCE` and `BACKUP_TABLES` entries for a new table.
4. Test the migration in `tests/integration/migrations.test.ts` and the upgrader in
   `tests/integration/backup.test.ts`, on both databases.
5. Bump the minor version (see [Releasing](releasing.md)).

## Recording decisions

When you make a choice that the [design plan](design-plan.md) does not settle, or change one that
was made before, add it to [decisions.md](decisions.md):

- the next free number (`D-111`, …), under the heading of the current phase;
- a bold title that states the decision, then what was chosen and why, and what it replaces if
  anything ("amends D-51");
- cite the number in the code comment where the rule is enforced and in the docs that describe it.

When a piece of work is finished, add a section to the [build log](build-log.md) with a
requirement → where → tested-by table, the decisions it made and the gate result (test counts and
coverage).
