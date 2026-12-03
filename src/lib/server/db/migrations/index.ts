import type { Migration } from 'kysely/migration';
import * as m0001 from './0001_init';

/**
 * Static migration list (bundled into the server build, no filesystem scanning).
 * Append new migrations here; never edit or reorder existing ones.
 * The backup manifest's `schema_version` is the name of the last migration.
 */
export const migrations: Record<string, Migration> = {
	'0001_init': m0001
};

export const SCHEMA_VERSION = Object.keys(migrations).at(-1) as string;
