# Contributing to readykit

Thanks for your interest in readykit. Bug reports, fixes, translations and documentation
improvements are all welcome.

## Before you start

- **Bugs:** open an issue with the [bug report form](https://github.com/DCCoder90/readykit/issues/new/choose).
  Include the version (the image tag you run, or `info.version` in `/api/v1/openapi.json`), the
  database (SQLite or PostgreSQL) and how you run it.
- **Features:** open a feature request first, so we can agree on the shape before you write code.
  readykit tries to stay small and focused on preparedness: inventory, expiry, kits, inspections and
  restocking.
- **Security issues:** please don't open a public issue. See [SECURITY.md](SECURITY.md).

## Development setup

You need Node.js 22.17 or newer and Docker (the tests start a throwaway PostgreSQL and S3 service).

```sh
git clone https://github.com/DCCoder90/readykit.git
cd readykit
npm ci
npm run dev        # http://localhost:5173
```

The first account you create becomes the instance admin. See
[docs/developer/development.md](docs/developer/development.md) for the full setup and
[docs/developer/architecture.md](docs/developer/architecture.md) for how the code is organised.

## The gate

Every change must pass the same checks CI runs:

```sh
npm run gate
```

That runs `check` (svelte-check and strict TypeScript, no warnings), `lint` (Prettier, ESLint and
the untranslated-text check), `test:coverage` (unit and integration tests on SQLite and PostgreSQL),
`build`, and `test:e2e` (Playwright on both databases, phone and desktop sizes). See
[docs/developer/testing.md](docs/developer/testing.md) for running a single test.

## Conventions

- **Formatting** is Prettier's; run `npx prettier --write .` before committing.
- **Svelte 5 runes** everywhere (`$state`, `$derived`, `$props`).
- **Business rules live in `src/lib/server/services/`**, not in routes. Routes and the REST API both
  call the same services, so validation, history and permissions stay in one place.
- **Database changes** are new migrations in `src/lib/server/db/migrations/`, written so they run
  unchanged on SQLite and PostgreSQL, plus a backup upgrader in `services/backup.ts` so older backups
  still restore. Never edit a released migration.
- **No hard-coded UI text.** Add strings to `messages/en.json` and use them through Paraglide
  (`m.key()`); `npm run lint` fails on untranslated text. See
  [docs/developer/i18n.md](docs/developer/i18n.md).
- **Tests come with the change:** integration tests for service rules (both databases), Playwright
  tests for anything a person clicks through.
- **Decisions:** when you choose something the docs don't settle, add a short entry to
  [docs/developer/decisions.md](docs/developer/decisions.md) with the reason.
- **Test data is made up.** Never put real people's names, addresses or inventories in fixtures,
  screenshots or examples.

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Make your change, with tests and any documentation it needs (user guide in `docs/user/`,
   self-hosting in `docs/self-hosting/`).
3. Run `npm run gate` and make sure it passes.
4. Open a pull request and fill in the template. Keep it focused on one change.

## Translations

readykit's interface is English today and ready for more languages. To add one, copy
`messages/en.json` to `messages/<locale>.json`, translate the values, and list the locale in
`project.inlang/settings.json`. Details are in [docs/developer/i18n.md](docs/developer/i18n.md).

## License

By contributing, you agree that your contributions are licensed under
[Creative Commons Attribution-NonCommercial-ShareAlike 4.0](LICENSE) (CC BY-NC-SA 4.0).
