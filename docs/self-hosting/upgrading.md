# Upgrading

- [Before you upgrade](#before-you-upgrade)
- [Pinning an image tag](#pinning-an-image-tag)
- [Upgrading a container](#upgrading-a-container)
- [What happens on start](#what-happens-on-start)
- [Rolling back](#rolling-back)
- [Upgrading from source](#upgrading-from-source)

## Before you upgrade

1. **Make a backup**: **Admin › Download backup**, and keep it off the server (see
   [Backup and restore](backup-and-restore.md)).
2. Read the release notes for the versions between yours and the new one. Your current version is
   in the backup's `manifest.json` (`app_version`) and in `/api/v1/openapi.json` (`info.version`).

readykit follows [semantic versioning](https://semver.org). Before 1.0, a new minor version
(`0.6` → `0.7`) can add features and database migrations; a patch version (`0.7.0` → `0.7.1`) only
fixes things.

## Pinning an image tag

Each release is published as `ghcr.io/dccoder90/readykit` with two tags:

| Tag     | Moves?                           | Use it when                                              |
| ------- | -------------------------------- | -------------------------------------------------------- |
| `0.7.0` | Never                            | You want to choose every upgrade yourself                |
| `0.7`   | To each new patch release of 0.7 | You want fixes automatically, but not new minor versions |

There is no `latest` tag, so an image never jumps to a new minor version by surprise.

## Upgrading a container

With Docker Compose, change the tag in `docker-compose.yml`, then:

```sh
docker compose pull
docker compose up -d
```

With plain Docker:

```sh
docker pull ghcr.io/dccoder90/readykit:0.7.1
docker stop readykit && docker rm readykit
docker run -d --name readykit -p 3000:3000 -v readykit-data:/data ghcr.io/dccoder90/readykit:0.7.1
```

Keep the same volume, environment variables and `AUTH_SECRET` (or the `auth-secret` file in
`/data`), or everyone is signed out.

## What happens on start

At start-up readykit applies every database migration it does not have yet, in order, before it
serves any request. Migrations are bundled in the image and forward-only (D-11): there are no
"down" migrations. The container's health check (`GET /healthz`) passes once the database answers.

If a migration fails, start-up fails with "Database migration failed at <name>" and the error.
Check the logs, then either fix the cause and start again, or [roll back](#rolling-back).

Run one instance while upgrading. Two instances with different versions on the same PostgreSQL
database would both try to migrate it.

## Rolling back

Because migrations only go forward, an older image cannot run on a database that a newer version
has migrated. To go back:

1. Stop readykit.
2. Start the **old** image on an **empty** database and data volume (for example a new volume, or
   a new PostgreSQL database), and create a first account.
3. Restore the backup you made **before** the upgrade (**Admin › Restore a backup**).

A backup made by the newer version is refused by the older one ("backup version unsupported"),
which is why the backup before the upgrade matters. If you copied the data yourself instead (the
`/data` volume or a `pg_dump` made before the upgrade), put that copy back and start the old image.

Restoring a backup made by an **older** version onto a newer one always works: it is upgraded on
the way in.

## Upgrading from source

```sh
git fetch --tags
git checkout v0.7.1
npm ci
npm run build
npm start
```

Migrations run on start, as with the image.
