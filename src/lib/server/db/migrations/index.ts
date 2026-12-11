import type { Migration } from 'kysely/migration';
import * as m0001 from './0001_init';
import * as m0002 from './0002_user_prefs';
import * as m0003 from './0003_saved_views';
import * as m0004 from './0004_item_consumable';
import * as m0005 from './0005_account_tokens';
import * as m0006 from './0006_history_inspection_ids';

/**
 * Static migration list (bundled into the server build, no filesystem scanning).
 * Append new migrations here; never edit or reorder existing ones.
 * The backup manifest's `schema_version` is the name of the last migration.
 */
export const migrations: Record<string, Migration> = {
	'0001_init': m0001,
	'0002_user_prefs': m0002,
	'0003_saved_views': m0003,
	'0004_item_consumable': m0004,
	'0005_account_tokens': m0005,
	'0006_history_inspection_ids': m0006
};

export const SCHEMA_VERSION = Object.keys(migrations).at(-1) as string;
