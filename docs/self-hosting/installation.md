# Installation

readykit runs as a single container. With no configuration at all it uses SQLite and keeps every
file under `/data`, so one volume holds everything.

- [Quick start with Docker](#quick-start-with-docker)
- [Docker Compose](#docker-compose)
- [Building the image](#building-the-image)
- [Running from source](#running-from-source)
- [The first account](#the-first-account)
- [Behind a reverse proxy](#behind-a-reverse-proxy)
- [Production checklist](#production-checklist)

## Quick start with Docker

Release images are published to the GitHub Container Registry as `ghcr.io/dccoder90/readykit`
(forks publish under their own account). Each release is tagged
with its full version (`0.7.0`) and its minor version (`0.7`); there is no `latest` tag (see
[Upgrading](upgrading.md#pinning-an-image-tag)).

```sh
docker run -d --name readykit \
  -p 3000:3000 \
  -v readykit-data:/data \
  ghcr.io/dccoder90/readykit:0.7
```

Open http://localhost:3000 and create the first account. If you built the image yourself (see
[Building the image](#building-the-image)), use its local name, for example `readykit`.

The image:

- runs as the unprivileged `node` user (uid 1000) and listens on port 3000;
- declares `/data` as its only volume: the SQLite database, local attachments, the generated auth
  secret and restore uploads live there (D-18);
- has a health check that calls `GET /healthz`, which answers `{"status":"ok","db":"sqlite"}` once
  the database responds.

If you bind-mount a host directory instead of a named volume, make it writable by uid 1000:

```sh
mkdir -p /srv/readykit && sudo chown 1000:1000 /srv/readykit
docker run -d --name readykit -p 3000:3000 -v /srv/readykit:/data ghcr.io/dccoder90/readykit:0.7
```

## Docker Compose

The repository has [docker-compose.example.yml](../../docker-compose.example.yml), a setup with
PostgreSQL. Copy it, change the passwords and `APP_URL`, and start it:

```sh
cp docker-compose.example.yml docker-compose.yml
docker compose up -d
```

### SQLite (default)

```yaml
services:
  readykit:
    image: ghcr.io/dccoder90/readykit:0.7
    restart: unless-stopped
    ports: ['3000:3000']
    environment:
      APP_URL: https://readykit.example.com
      TZ: Europe/Berlin # time zone of the nightly sweep (optional)
    volumes:
      - readykit-data:/data
volumes:
  readykit-data:
```

### PostgreSQL

readykit is tested with PostgreSQL 16. Create an empty database for it; readykit creates its tables
on first start.

```yaml
services:
  readykit:
    image: ghcr.io/dccoder90/readykit:0.7
    restart: unless-stopped
    ports: ['3000:3000']
    environment:
      APP_URL: https://readykit.example.com
      DATABASE_URL: postgres://readykit:change-me@db:5432/readykit
    volumes:
      - readykit-data:/data # still used for local files, the auth secret and restore uploads
    depends_on:
      db:
        condition: service_healthy
  db:
    image: postgres:16
    restart: unless-stopped
    environment:
      POSTGRES_USER: readykit
      POSTGRES_PASSWORD: change-me
      POSTGRES_DB: readykit
    volumes:
      - readykit-db:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U readykit']
      interval: 5s
      retries: 20
volumes:
  readykit-data:
  readykit-db:
```

Keep the `/data` volume even with PostgreSQL: it holds local attachments (unless you use
[S3 storage](storage.md)), the generated `auth-secret` (unless you set `AUTH_SECRET`) and the
staging area for backup restores.

You can switch between SQLite and PostgreSQL later with a backup and a restore (see
[Backup and restore](backup-and-restore.md#moving-to-another-server-or-database)).

## Building the image

```sh
docker build -t readykit .
```

Multi-architecture builds need no QEMU: everything runs on the build platform, and production
dependencies are installed for the target architecture from prebuilt binaries
(`better-sqlite3` ships them for every platform, `sharp` through its `@img/sharp-linux-*`
packages).

```sh
docker buildx build --platform linux/amd64,linux/arm64 -t registry.example.com/readykit:0.7.0 --push .
```

To check a freshly built image end to end, the repository has a container smoke test (it needs a
fresh instance, because the first account it creates must become the admin):

```sh
docker run -d -p 3000:3000 -v readykit-smoke:/data readykit
SMOKE_URL=http://localhost:3000 npx playwright test -c playwright.smoke.config.ts
```

## Running from source

You need Node.js 22.17 or newer (`engines` in `package.json`).

```sh
npm ci
npm run build
npm start            # http://localhost:3000, data in ./data
```

`npm start` runs `server.js`, which applies the same defaults as the image (see
[Behind a reverse proxy](#behind-a-reverse-proxy)) and starts the built server in `build/`.
Without `DATA_DIR` the data directory is `./data` relative to the working directory; the image sets
`DATA_DIR=/data`.

For development (hot reload, tests), see the [developer guide](../developer/development.md).

## The first account

On a new instance every page leads to **Set up readykit**. The first account created there becomes
the **instance admin**, whether it signs up with a password or through
[single sign-on](single-sign-on.md). After that, sign-up is closed: the admin can turn on **Allow
anyone to create an account** on the admin page, or add people who already have an account to a
collection (D-20). With single sign-on and `OIDC_AUTO_REGISTER` on (the default), the identity
provider decides who can create an account (D-82).

The admin page (**Admin**) also shows the storage status, whether `APP_URL` is set, the SSO redirect
URI, and the backup and restore controls.

## Behind a reverse proxy

readykit itself speaks plain HTTP. For anything beyond a trial, put it behind a reverse proxy that
terminates HTTPS, on its own host name (readykit does not support being served from a sub-path,
D-19).

**Set `APP_URL`** to the public address, for example `https://readykit.example.com`. It is used for:

- the origin of every request: `server.js` copies `APP_URL` to adapter-node's `ORIGIN` (D-17), so
  the cross-site request check and absolute URLs use the public address no matter what `Host`
  header the proxy sends;
- links in reminder digests, the calendar feed and QR labels;
- the single sign-on redirect URI (required when SSO is on);
- secure session cookies (an `https://` URL marks them `Secure`).

Without `APP_URL` (and without adapter-node's `ORIGIN` or `PROTOCOL_HEADER`), readykit builds each
request's URL from the `Host` header and uses the `X-Forwarded-Proto` header for the scheme, or
`http` when there is none. That is what makes a bare `docker run -p 3000:3000` work over plain HTTP
(D-90). Reminders then link to `http://localhost:3000`, and the admin page warns about it.

HTTPS matters beyond security: the offline mode (service worker), the camera barcode scanner and
the in-app camera for photos only work on HTTPS or `localhost`, and a service worker does not start
with an untrusted certificate. Without HTTPS, **Take photo** falls back to the phone's camera app.

Proxy settings to check:

- **Request size.** Attachments can be up to `UPLOAD_MAX_MB` (25 MB by default) and backup
  restores up to `RESTORE_MAX_MB` (4 GB by default). Raise the proxy's body limit to match (for
  example `client_max_body_size` in nginx), and allow a long enough timeout for restoring a large
  backup.
- **Forwarded headers.** Pass `X-Forwarded-Proto` if you do not set `APP_URL`.
- **No buffering requirements.** The backup download is streamed; there are no WebSockets.

A minimal nginx server block:

```nginx
server {
    listen 443 ssl;
    server_name readykit.example.com;
    # ssl_certificate ... ;

    client_max_body_size 4g;
    proxy_read_timeout 600s;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

With Caddy, `reverse_proxy 127.0.0.1:3000` in a site block for `readykit.example.com` is enough
(Caddy has no body size limit by default).

adapter-node's own variables (`ORIGIN`, `PROTOCOL_HEADER`, `HOST_HEADER`, `ADDRESS_HEADER`,
`XFF_DEPTH`, `BODY_SIZE_LIMIT`, …) are honoured too; `APP_URL` covers the common case. See
[Configuration](configuration.md#reverse-proxy-and-adapter-node).

## Production checklist

- HTTPS in front, `APP_URL` set to the public URL.
- A pinned image tag (`0.7` or `0.7.0`), not a moving one.
- Regular backups kept off the server: **Admin › Download backup**, see
  [Backup and restore](backup-and-restore.md).
- `TZ` set if the nightly sweep should run at local time (see
  [Notifications](notifications.md#the-scheduler)).
- Optional: [PostgreSQL](#postgresql), [S3 storage](storage.md),
  [single sign-on](single-sign-on.md), [reminders](notifications.md).
