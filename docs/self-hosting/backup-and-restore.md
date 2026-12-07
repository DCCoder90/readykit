# Backup and restore

readykit makes a complete backup of an instance as one file, and restores it onto SQLite or
PostgreSQL, from either. Only the **instance admin** can download or restore a backup (the
**Admin** page). The items list's CSV export is handy for spreadsheets, but it is not a backup.

- [What a backup contains](#what-a-backup-contains)
- [Making a backup](#making-a-backup)
- [Restoring a backup](#restoring-a-backup)
- [Moving to another server or database](#moving-to-another-server-or-database)
- [Backups from older and newer versions](#backups-from-older-and-newer-versions)
- [Copying the data yourself](#copying-the-data-yourself)

## What a backup contains

**Admin › Download backup** gives you one `.readykit.tar.gz`:

| Part                  | Contents                                                                                                                                     |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `manifest.json`       | Format and version, app version, schema version, source database, time, collections, row counts, file count, files that were already missing |
| `tables/<table>.json` | Every table as a JSON array of rows (text, numbers and null only, so rows move between databases unchanged)                                  |
| `files/<storage key>` | Every attachment file and thumbnail, those in the trash included                                                                             |

Everything is in it: every collection, account, membership, setting, item, batch, inspection,
history entry, notifier, API key (as a hash), saved view and file. Not included: sessions and
pending verifications (everyone signs in again after a restore) and the search index (rebuilt after
a restore). Accounts keep their password hashes, so people sign in with the same passwords on the
restored instance (D-63, D-64).

The backup is read in one transaction, so it is consistent even while people use readykit. A file
that is already missing from storage is listed in the manifest instead of failing the backup.

**A backup contains secrets**: password hashes, hashed API keys, notifier secrets (webhook signing
secrets, ntfy tokens) and everything in your inventory. Store it like one.

## Making a backup

1. Sign in as the instance admin and open **Admin**.
2. Choose **Download backup**.

The file is streamed as it is written; if reading storage fails part way, the download is aborted
rather than saved incomplete (D-69). Keep backups somewhere other than the server, and make one
before every upgrade.

There is no scheduled backup inside readykit. To automate it, copy the data yourself (see
[Copying the data yourself](#copying-the-data-yourself)) with your usual backup tool.

## Restoring a backup

1. Open **Admin › Restore a backup** and upload the file (this needs JavaScript in the browser:
   the file is streamed to the server instead of being sent as a form, D-70).
2. readykit unpacks it into `$DATA_DIR/restore/` and checks it: the manifest and versions, that
   every table is present with the counted rows, only known tables and columns, that every
   referenced file is in the archive, and the unpacked size. It then shows a summary
   (collections, row counts, files, and the version the backup came from). **Nothing has changed
   yet.**
3. Confirm. If the instance already has data, type `REPLACE` first: **everything on the instance is
   replaced** by the backup (D-66).
4. Everyone, including you, is signed out. Sign in with an account from the backup.

The restore runs in one database transaction. If the rows do not fit together, the database
refuses them and the instance is left as it was. Files of the replaced data are removed from
storage after the new data is committed. Uploads nobody confirms are deleted after a day (D-65).

Limits:

- the uploaded file may be up to `RESTORE_MAX_MB` (default 4096 MB);
- it may unpack to at most four times that;
- your reverse proxy must accept a body that large (see
  [Behind a reverse proxy](installation.md#behind-a-reverse-proxy)).

## Moving to another server or database

A backup restores onto either database, whichever it was made on. To move:

1. On the old instance, **Admin › Download backup**.
2. Install readykit on the new server, with the database and storage you want (for example
   `DATABASE_URL=postgres://…` and `STORAGE_DRIVER=s3`).
3. Open it and create the first account (it becomes the admin).
4. **Admin › Restore a backup**. A fresh instance with no collections restores without the typed
   confirmation.
5. Sign in with an account from the backup. The account you created in step 3 is gone unless it
   was in the backup too.

Then point your DNS or proxy at the new instance. Calendar links, API keys and notifiers move with
the backup; links in them use the new instance's `APP_URL`.

## Backups from older and newer versions

The manifest records the schema version (the name of the last database migration) it was made
with.

- **Older backups restore.** Each migration that changes a backed-up table comes with an upgrader,
  and a backup from an older version is brought forward step by step before it is checked. The
  summary says which version it was upgraded from (D-67, D-101).
- **Newer backups do not.** A backup made by a newer readykit, or with an unknown format, is refused
  with "backup version unsupported". Upgrade the instance first, then restore.

So a backup taken before an upgrade can be restored on the upgraded version, but a backup taken
after an upgrade cannot be restored on the older version. See [Upgrading](upgrading.md).

## Copying the data yourself

You can also copy the data with your own tools while readykit is stopped:

| Setup                    | What to copy                                                          |
| ------------------------ | --------------------------------------------------------------------- |
| SQLite, local files      | The whole `/data` volume (database, files, `auth-secret`)             |
| PostgreSQL, local files  | `pg_dump` of the database, plus `/data` (files, `auth-secret`)        |
| Any database, S3 storage | The database (as above), plus the bucket (or its `STORAGE_S3_PREFIX`) |

Copying SQLite while readykit runs can catch the database mid-write (it uses WAL mode). If you must,
use `sqlite3 readykit.db ".backup copy.db"` instead of copying the file. A copy made this way only
restores onto the same kind of database and the same or a newer readykit version; use the in-app
backup to change databases.
