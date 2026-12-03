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
