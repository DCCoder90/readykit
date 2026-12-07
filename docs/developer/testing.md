# Testing

readykit is tested on real databases and real storage; nothing in the data layer is mocked. Every
integration and end-to-end test runs on both SQLite and PostgreSQL (D-14, D-15).

- [Layout](#layout)
- [Vitest](#vitest)
- [Coverage](#coverage)
- [Playwright](#playwright)
- [Running one test](#running-one-test)
- [Container smoke test](#container-smoke-test)
- [Writing tests](#writing-tests)

## Layout

```text
tests/
  unit/            pure functions and small modules (no database)
  integration/     services, routes and API on a real database (SQLite or PostgreSQL)
  e2e/             Playwright: *.e2e.ts (phone), desktop/*.e2e.ts (desktop), setup.e2e-setup.ts
  smoke/           container smoke test (playwright.smoke.config.ts)
  helpers/         db.ts, svc.ts, images.ts for integration tests
  fixtures/        i18n check fixtures, sample images
  global-setup.ts  starts the test services (Docker)
  services.ts      connection details of the test services
  docker-compose.yml
```

Docker must be running for any Vitest or e2e run: the global setup starts PostgreSQL and the S3
server (see [Test services](development.md#test-services)). `KEEP_TEST_SERVICES=1` keeps them
between runs.

## Vitest

`vite.config.ts` defines three projects:

| Project        | Files                            | Database                        |
| -------------- | -------------------------------- | ------------------------------- |
| `unit`         | `tests/unit/**/*.test.ts`        | none                            |
| `int-sqlite`   | `tests/integration/**/*.test.ts` | SQLite (`TEST_DB=sqlite`)       |
| `int-postgres` | `tests/integration/**/*.test.ts` | PostgreSQL (`TEST_DB=postgres`) |

The integration files are the same for both databases; the project sets `TEST_DB`, and
`tests/helpers/db.ts` gives each call a brand-new database: a temporary SQLite file, or
`CREATE DATABASE` on the throwaway PostgreSQL. Integration tests have a 30 s timeout (60 s for hooks).

`expect.requireAssertions` is on: a test that asserts nothing fails.

```sh
npm test                    # all three projects
npm run test:unit
npm run test:sqlite         # unit + int-sqlite
npm run test:postgres       # unit + int-postgres
```

## Coverage

```sh
npm run test:coverage       # all projects, V8 coverage
npm run coverage:report     # line coverage for services/ and notify/
```

Coverage is collected for `src/lib/server/**/*.ts` and written to `coverage/` (text summary, JSON
summary, HTML). The run fails when line coverage drops below **85 %** in
`src/lib/server/services/**` or `src/lib/server/notify/**`.

## Playwright

E2E tests run against the **production build** (`npm run build` first). `playwright.config.ts`
starts one server per database with `tests/e2e/serve.mjs`, each with a fresh data directory under
`tests/e2e/.data/` and the scheduler off:

| Database   | Port | Data                                            |
| ---------- | ---- | ----------------------------------------------- |
| SQLite     | 4173 | `tests/e2e/.data/sqlite`                        |
| PostgreSQL | 4174 | a new database `rk_e2e_4174` on the test server |

Projects, for each database (`sqlite`, `postgres`):

| Project        | Runs                                                                           | Device                       |
| -------------- | ------------------------------------------------------------------------------ | ---------------------------- |
| `setup-<db>`   | `*.e2e-setup.ts`: creates the first account (the admin) and opens registration | Pixel 7                      |
| `<db>`         | every `*.e2e.ts` except `tests/e2e/desktop/`                                   | Pixel 7 (phone layout)       |
| `<db>-desktop` | `tests/e2e/desktop/*.e2e.ts`                                                   | Desktop Chrome at 1440 × 900 |

The phone and desktop projects depend on their setup project. Two workers, no retries, tests within a
file run in order; traces are kept for failures, and the HTML report goes to `playwright-report/`.

`E2E_DB=sqlite` or `E2E_DB=postgres` limits a run, including the servers started, to one database
(the CI matrix uses it).

```sh
npm run build
npm run test:e2e                         # both databases
E2E_DB=sqlite npx playwright test        # SQLite only
npx playwright show-report               # after a failure
```

### Fixtures

`tests/e2e/fixtures.ts` exports `test` (Playwright's, extended with a `dbKind` option that tells a
test which database the server uses) and `expect`, plus helpers:

| Helper                                      | Does                                                       |
| ------------------------------------------- | ---------------------------------------------------------- |
| `go(page, url)`                             | `page.goto` and wait for hydration                         |
| `ready(page)`                               | wait until `html[data-ready="1"]` (set by the root layout) |
| `signUp(page, name?, email?)`               | register a new account (registration is open after setup)  |
| `signIn(page, email, password?)`            | sign in                                                    |
| `createCollection(page, name, units?)`      | create a collection, returns its id                        |
| `addLocation(page, cid, …)`                 | add a location                                             |
| `uniqueEmail(prefix?)`, `ADMIN`, `PASSWORD` | test identities                                            |

Tests that need their own server (to stop it, wipe it, or start it with other variables, such as
the zero-config and offline tests) use `startServer()` from `tests/e2e/server.ts`.

Wait for hydration (`go`/`ready`) before interacting; locate elements by role and label, the way a
person would.

## Running one test

```sh
# one Vitest file, one database
npx vitest run --project int-sqlite tests/integration/items.test.ts

# by test name
npx vitest run --project unit -t "part of the test name"

# one e2e file on one database (the setup project runs first automatically)
E2E_DB=sqlite npx playwright test tests/e2e/kits.e2e.ts --project sqlite

# one desktop e2e test by title
E2E_DB=postgres npx playwright test tests/e2e/desktop/items.e2e.ts --project postgres-desktop -g "sort"
```

Add `KEEP_TEST_SERVICES=1` to skip starting and stopping the containers each time.

## Container smoke test

`tests/smoke/container.smoke.ts` checks a running image from the outside: the core flows, then a
backup and a restore. It needs a fresh instance:

```sh
docker build -t readykit .
docker run -d --name readykit-smoke -p 3000:3000 -v readykit-smoke:/data readykit
SMOKE_URL=http://localhost:3000 npx playwright test -c playwright.smoke.config.ts
docker rm -f readykit-smoke && docker volume rm readykit-smoke
```

## Writing tests

- **Services** get integration tests with `createTestCtx()` from `tests/helpers/svc.ts` (a real
  database, local or S3 storage, and a mutable clock: set `ctx.clock.now`). `ownerWithCollection()`
  and `memberAccess()` give you an `Access` for a role.
- **Pure logic** (parsing, dates, filters, config) gets unit tests.
- **User flows** get an e2e test; put it in `tests/e2e/desktop/` only when it is about the desktop
  layout.
- **Rules from decisions** deserve a test that fails without the rule (several do, e.g. the
  zero-config HTTP test for D-90).
- Every new `/api/v1` route must be added to `src/lib/server/openapi.ts`, or
  `tests/unit/openapi.test.ts` fails.
- Record the requirement → where → tested-by rows in the [build log](build-log.md).
