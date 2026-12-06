/**
 * Account-wide API keys (D-107): api_tokens.collection_id becomes nullable (null = the key works in
 * every collection its owner belongs to). Neither dialect-free Kysely nor SQLite can drop NOT NULL
 * in place, so the table is rebuilt: create, copy, drop, rename. Nothing references api_tokens.
 */
import type { Kysely } from 'kysely';

type Any = Kysely<any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- migrations are written against an untyped schema snapshot

const COLUMNS = [
	'id',
	'user_id',
	'collection_id',
	'name',
	'token_hash',
	'scope',
	'last_used_at',
	'created_at',
	'revoked_at'
] as const;

export async function up(db: Any): Promise<void> {
	await db.schema
		.createTable('api_tokens_next')
		.addColumn('id', 'text', (c) => c.primaryKey())
		.addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
		.addColumn('collection_id', 'text', (c) => c.references('collections.id'))
		.addColumn('name', 'text', (c) => c.notNull())
		.addColumn('token_hash', 'text', (c) => c.notNull())
		.addColumn('scope', 'text', (c) => c.notNull())
		.addColumn('last_used_at', 'text')
		.addColumn('created_at', 'text', (c) => c.notNull())
		.addColumn('revoked_at', 'text')
		.execute();
	await db
		.insertInto('api_tokens_next')
		.columns([...COLUMNS])
		.expression(db.selectFrom('api_tokens').select([...COLUMNS]))
		.execute();
	await db.schema.dropTable('api_tokens').execute();
	await db.schema.alterTable('api_tokens_next').renameTo('api_tokens').execute();
	await db.schema
		.createIndex('api_tokens_token_hash_unique')
		.on('api_tokens')
		.column('token_hash')
		.unique()
		.execute();
	await db.schema
		.createIndex('api_tokens_user_idx')
		.on('api_tokens')
		.columns(['user_id', 'collection_id'])
		.execute();
}
