/**
 * Per-user UI preferences (theme, accent, density, navigation, dashboard), stored as JSON text.
 * Additive and portable: one text column with a constant default, so existing rows get '{}'.
 */
import type { Kysely } from 'kysely';

type Any = Kysely<any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- migrations are written against an untyped schema snapshot

export async function up(db: Any): Promise<void> {
	await db.schema
		.alterTable('users')
		.addColumn('prefs', 'text', (c) => c.notNull().defaultTo('{}'))
		.execute();
}
