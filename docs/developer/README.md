# Developer documentation

readykit is a SvelteKit app (Svelte 5 runes, adapter-node) with a service layer on Kysely that runs
the same on SQLite and PostgreSQL. Start with the architecture, then the development guide.

| Page                            | What it covers                                                                                 |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| [Architecture](architecture.md) | Directory map, request flow, services and access, migrations, storage, scheduler, offline, API |
| [Development](development.md)   | Prerequisites, npm scripts, the gate, test services, conventions, recording decisions          |
| [Testing](testing.md)           | Vitest projects, coverage, Playwright projects and fixtures, running one test                  |
| [REST API](api.md)              | Keys, the `/api/v1` tree, partial updates, names, import, errors, OpenAPI, examples            |
| [Translations](i18n.md)         | Paraglide, the message catalog, adding a locale, the untranslated-text check                   |
| [Releasing](releasing.md)       | Versioning, tags, the release workflow, what to update                                         |

Project records:

| Page                                     | What it is                                                                                                                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Design plan](design-plan.md)            | The original design plan: decisions, architecture, data model and rules, release split, phases. Its "Decisions", "Rules", "Release split" and "Deferred" sections are binding. |
| [Implementation decisions](decisions.md) | Choices made where the plan is silent or ambiguous, numbered D-01 to D-110, each with its reason. Cited in code and docs as "D-nnn".                                           |
| [Build log](build-log.md)                | Phase-by-phase build log, with a requirement → where → tested-by table for each phase and the gate results.                                                                    |

For running readykit rather than working on it, see [Self-hosting](../self-hosting/README.md). The
[user guide](../user/README.md) explains the app itself.
