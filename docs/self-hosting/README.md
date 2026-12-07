# Self-hosting readykit

readykit is one Node.js server with a database (SQLite by default, or PostgreSQL) and a place for
attached files (a local directory by default, or an S3-compatible bucket). It ships as a container
image for `linux/amd64` and `linux/arm64`.

| Page                                        | What it covers                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| [Installation](installation.md)             | `docker run`, Docker Compose, building the image, running from source, proxies |
| [Configuration](configuration.md)           | Every environment variable                                                     |
| [File storage](storage.md)                  | Local files or S3-compatible storage, upload limits                            |
| [Single sign-on](single-sign-on.md)         | OpenID Connect setup, with provider examples                                   |
| [Backup and restore](backup-and-restore.md) | What a backup holds, restoring across databases and versions                   |
| [Notifications](notifications.md)           | Daily digests by webhook, ntfy or Apprise, and the calendar feed               |
| [Upgrading](upgrading.md)                   | Image tags, migrations, rolling back                                           |

How to use the app itself is in the [user guide](../user/README.md). Developer documentation is in
[docs/developer](../developer/README.md).

> readykit gives inspection prompts, not safety guarantees. It reminds you to look at things on a
> schedule you choose; it cannot tell whether a fire extinguisher, a medication, a battery or a
> water supply is actually safe to rely on.
