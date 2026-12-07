# Configuration

Everything is set with environment variables, and all of them are optional. They are read and
checked once at start-up (`src/lib/server/config.ts`); an invalid value stops the server with a
message naming the variable. Boolean variables accept `1`, `true`, `yes` or `on` (any case); any
other value means off.

- [General](#general)
- [Database](#database)
- [File storage](#file-storage)
- [Single sign-on (OpenID Connect)](#single-sign-on-openid-connect)
- [Scheduler and reminders](#scheduler-and-reminders)
- [Barcodes](#barcodes)
- [Reverse proxy and adapter-node](#reverse-proxy-and-adapter-node)

## General

| Variable         | Default                   | Meaning                                                                                                                                                                                          |
| ---------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `APP_URL`        | `http://localhost:$PORT`  | Public URL, e.g. `https://readykit.example.com`. Used for links in reminders, the calendar feed and QR labels, for the SSO redirect URI and for request-origin checks. **Set it in production.** |
| `PORT`           | `3000`                    | HTTP port.                                                                                                                                                                                       |
| `HOST`           | `0.0.0.0`                 | Address to listen on.                                                                                                                                                                            |
| `DATA_DIR`       | `/data` (image), `./data` | Where the SQLite database, local files, the generated auth secret and restore uploads live.                                                                                                      |
| `AUTH_SECRET`    | generated                 | Signs sessions (at least 16 characters). If unset, a random one is created on first start and kept in `$DATA_DIR/auth-secret`. Changing it signs everyone out.                                   |
| `UPLOAD_MAX_MB`  | `25`                      | Largest attachment (photo, PDF) accepted.                                                                                                                                                        |
| `RESTORE_MAX_MB` | `4096`                    | Largest backup file accepted for restore. A backup may unpack to at most four times this.                                                                                                        |
| `LOG_LEVEL`      | `info`                    | `debug`, `info`, `warn` or `error`. Lower levels are silenced (D-86).                                                                                                                            |

Without `APP_URL`, readykit answers on whatever address you open it at, over plain HTTP, or over
HTTPS when a proxy in front sends `X-Forwarded-Proto: https` (D-90). See
[Behind a reverse proxy](installation.md#behind-a-reverse-proxy).

Password hashes do not depend on `AUTH_SECRET`, so changing it (or restoring onto an instance with a
different one) only signs people out.

## Database

| Variable       | Default                      | Meaning                                                                                                                               |
| -------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL` | `file:$DATA_DIR/readykit.db` | `file:/path/to.db` (or `sqlite:/path/to.db`) for SQLite, or `postgres://user:pass@host:5432/db` (or `postgresql://…`) for PostgreSQL. |

- SQLite runs in WAL mode with foreign keys on. Keep the database on local disk, not a network
  share.
- PostgreSQL is tested with version 16. The database must exist; readykit creates and migrates its
  tables on start. It opens up to 10 connections.
- Both databases hold exactly the same data, and a backup from one restores onto the other.

## File storage

| Variable                       | Default             | Meaning                                                                        |
| ------------------------------ | ------------------- | ------------------------------------------------------------------------------ |
| `STORAGE_DRIVER`               | `local`             | `local` (files on disk) or `s3` (any S3-compatible service).                   |
| `STORAGE_LOCAL_DIR`            | `$DATA_DIR/files`   | Directory for `local`.                                                         |
| `STORAGE_S3_BUCKET`            | —                   | Bucket (required for `s3`).                                                    |
| `STORAGE_S3_ENDPOINT`          | AWS                 | Endpoint URL for MinIO, Garage, Ceph, R2, …                                    |
| `STORAGE_S3_REGION`            | `us-east-1`         | Region.                                                                        |
| `STORAGE_S3_ACCESS_KEY_ID`     | SDK default chain   | Access key.                                                                    |
| `STORAGE_S3_SECRET_ACCESS_KEY` | SDK default chain   | Secret key.                                                                    |
| `STORAGE_S3_FORCE_PATH_STYLE`  | on with an endpoint | Path-style URLs (`https://host/bucket/key`), which most non-AWS services need. |
| `STORAGE_S3_PREFIX`            | empty               | Key prefix, to share a bucket.                                                 |

The access key and secret are used only when both are set; otherwise the AWS SDK's default
credential chain applies (`AWS_ACCESS_KEY_ID`, instance roles, …). Details in
[File storage](storage.md).

## Single sign-on (OpenID Connect)

Set the first three to turn it on; `APP_URL` must be set too. Local accounts keep working unless
you turn them off.

| Variable                   | Default                | Meaning                                                                                                                                                                                                     |
| -------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OIDC_ISSUER`              | —                      | Issuer URL. readykit reads `<issuer>/.well-known/openid-configuration`.                                                                                                                                     |
| `OIDC_CLIENT_ID`           | —                      | Client id.                                                                                                                                                                                                  |
| `OIDC_CLIENT_SECRET`       | —                      | Client secret (confidential client).                                                                                                                                                                        |
| `OIDC_SCOPES`              | `openid profile email` | Scopes to ask for (space or comma separated). Add the scope that releases your required claim, e.g. `groups`.                                                                                               |
| `OIDC_PROVIDER_NAME`       | `SSO`                  | Button text: "Sign in with …".                                                                                                                                                                              |
| `OIDC_REQUIRED_CLAIM`      | —                      | Only let people in whose ID token has this claim … (exact claim name, e.g. `groups` or `https://readykit.example.com/roles`).                                                                               |
| `OIDC_REQUIRED_VALUE`      | —                      | … with this value (in a list, or as the whole string). Set both or neither. It is checked at every sign-in.                                                                                                 |
| `OIDC_AUTO_REGISTER`       | `true`                 | Create an account the first time someone signs in with the provider, even while local registration is closed. With `false`, only people whose readykit account is already connected to the provider get in. |
| `OIDC_DISABLE_LOCAL_LOGIN` | `false`                | Turn off passwords: sign-in, registration and password changes go through the provider only. Needs `OIDC_AUTO_REGISTER` on.                                                                                 |

The server refuses to start when only some of `OIDC_ISSUER`, `OIDC_CLIENT_ID` and
`OIDC_CLIENT_SECRET` are set, when `APP_URL` is missing, when only one of the required claim and
value is set, or when `OIDC_DISABLE_LOCAL_LOGIN` is on with `OIDC_AUTO_REGISTER=false` (D-88).
Setup and provider examples: [Single sign-on](single-sign-on.md).

## Scheduler and reminders

| Variable            | Default                     | Meaning                                                                                                                                            |
| ------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SCHEDULER_ENABLED` | `true`                      | Runs the daily sweep (inspection due dates) and sends reminder digests. Digests are claimed in the database, so two instances never both send one. |
| `SWEEP_TIME`        | `03:00`                     | Time of the daily sweep (`HH:MM`), in the server's time zone.                                                                                      |
| `TZ`                | system (`UTC` in the image) | The server's time zone, e.g. `Europe/Berlin`. Only affects `SWEEP_TIME`; due dates and digest times use each collection's own time zone.           |

Digest times, notifiers and look-ahead windows are set per collection in the app, not with
environment variables. See [Notifications](notifications.md).

## Barcodes

| Variable              | Default                           | Meaning                                                          |
| --------------------- | --------------------------------- | ---------------------------------------------------------------- |
| `OPEN_FOOD_FACTS_URL` | `https://world.openfoodfacts.org` | Product lookup service, e.g. a mirror. Only used when turned on. |

The lookup is **off** until the instance admin turns it on (Admin › "Look up barcodes on Open Food
Facts"). When it is on, readykit sends only the scanned code, only for product codes (8 to 14
digits), and only when no item in the collection already has that code. The request names readykit
and its version, nothing about your instance (D-77).

The barcode reader runs in the browser. It uses the built-in `BarcodeDetector` where there is one,
otherwise a WebAssembly decoder that readykit serves itself, so nothing is loaded from a CDN.
Reading from a photo works without camera permission.

## Reverse proxy and adapter-node

readykit is built with SvelteKit's adapter-node, and `server.js` (the entry point of the image and
of `npm start`) sets a few of its variables for you:

| Variable          | What readykit does                                                                                                                                                                                                                     |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ORIGIN`          | Set from `APP_URL` (trailing slashes removed) unless you set it yourself.                                                                                                                                                              |
| `PROTOCOL_HEADER` | When neither `ORIGIN`/`APP_URL` nor `PROTOCOL_HEADER` is set, it becomes `x-forwarded-proto`, and requests without that header are treated as `http` (D-90).                                                                           |
| `BODY_SIZE_LIMIT` | Lifted to unlimited unless you set it, because readykit limits each route itself: 1 MB for ordinary forms, 5 MB for CSV imports, `UPLOAD_MAX_MB` for attachments and `RESTORE_MAX_MB` for restores (D-68). Set it to add an outer cap. |

Other adapter-node variables (`HOST_HEADER`, `ADDRESS_HEADER`, `XFF_DEPTH`, `SHUTDOWN_TIMEOUT`, …)
work as documented by SvelteKit.
