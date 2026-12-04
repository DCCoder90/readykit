/**
 * Saved views: a person's named items-list queries, per collection. Personal UI state, like prefs:
 * no trash, no history. `query` is the canonical query string (#lib/server/item-filters.ts).
 * Portable: text and integer columns only; the user's views go with the user (on delete cascade).
 */
import type { Kysely } from 'kysely';

type Any = Kysely<any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- migrations are written against an untyped schema snapshot

export async function up(db: Any): Promise<void> {
	await db.schema
		.createTable('saved_views')
		.addColumn('id', 'text', (c) => c.primaryKey())
		.addColumn('collection_id', 'text', (c) => c.notNull().references('collections.id'))
		.addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
		.addColumn('name', 'text', (c) => c.notNull())
		.addColumn('query', 'text', (c) => c.notNull())
		.addColumn('position', 'integer', (c) => c.notNull())
		.addColumn('created_at', 'text', (c) => c.notNull())
		.addColumn('updated_at', 'text', (c) => c.notNull())
		.execute();
	await db.schema
		.createIndex('saved_views_user_coll')
		.on('saved_views')
		.columns(['user_id', 'collection_id'])
		.execute();
}
