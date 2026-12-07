# Releasing

- [Versioning](#versioning)
- [Checklist](#checklist)
- [Tagging](#tagging)
- [The release workflow](#the-release-workflow)

## Versioning

readykit uses [semantic versioning](https://semver.org). The version lives in `package.json`
(`version`) and shows up in backups (`app_version`), in the OpenAPI document (`info.version`) and in
the User-Agent of Open Food Facts lookups (D-87).

Before 1.0:

| Change                                                  | Bump                      |
| ------------------------------------------------------- | ------------------------- |
| A database migration (any new file in `db/migrations/`) | minor (`0.6.x` → `0.7.0`) |
| A new feature or a change in behaviour or in the API    | minor                     |
| Fixes only, no migration                                | patch (`0.7.0` → `0.7.1`) |

A migration always means a minor version, so a patch release can always be rolled back by
switching the image tag: patch releases never change the schema. Image tags follow the version
(see [Upgrading](../self-hosting/upgrading.md#pinning-an-image-tag)), so people who pin `0.7` get
patches but never a migration they did not choose.

## Checklist

1. The gate passes: `npm run gate` (both databases).
2. Set the version: `npm version 0.7.1 --no-git-tag-version` (updates `package.json` and
   `package-lock.json`).
3. If the release adds a migration, it has its `BACKUP_UPGRADES` entry and a test that restores a
   backup from the previous version (see
   [Changing the database schema](development.md#changing-the-database-schema)).
4. Record the work:
   - a section in the [build log](build-log.md) with the version in its title, the requirement →
     where → tested-by table, the decisions made and the gate result;
   - new decisions in [decisions.md](decisions.md), cited in code and docs;
   - the user-facing docs in [docs/user](../user/README.md) and
     [docs/self-hosting](../self-hosting/README.md) if behaviour, configuration or the API changed,
     and the feature list in the top-level `README.md`.
5. Commit, with the version in the subject (for example "Kits checked against their contents'
   minimums, bulk move (v0.7.0)").

## Tagging

Tag the release commit with `v` and the version, and push the tag:

```sh
git tag -a v0.7.1 -m "v0.7.1"
git push origin v0.7.1
```

The tag must match `package.json`'s version.

## The release workflow

`.github/workflows/release.yml` runs on every pushed tag matching `v*`:

1. sets up QEMU and Buildx, and logs in to the GitHub Container Registry with the workflow's
   `GITHUB_TOKEN` (`packages: write`);
2. builds the `Dockerfile` for `linux/amd64` and `linux/arm64`;
3. pushes `ghcr.io/<owner>/<repository>` (lower-cased by the metadata action) with two tags from
   the version: `X.Y.Z` and `X.Y` (for `v0.7.1`: `0.7.1` and `0.7`), plus OCI labels.

No `latest` tag is pushed. A pre-release tag such as `v0.8.0-rc.1` gets only its full version as a
tag, so `0.8` keeps pointing at the last full release.

CI (`.github/workflows/ci.yml`) is separate: it runs check, lint, Vitest with coverage, build and
Playwright on pushes to `main` and on pull requests, once per database. The release workflow does
not run the tests again, so only tag a commit whose CI run passed.

After the image is published, try it once with the container smoke test (see
[Testing](testing.md#container-smoke-test)) against the pulled image.
