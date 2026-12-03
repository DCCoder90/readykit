import { sql, type Kysely } from 'kysely';
import type { DB } from '../db/schema.ts';
import { queryTokens, upsertDocument, type SearchDoc, type SearchProvider } from './index.ts';

/** PostgreSQL full-text search with the `simple` configuration (no stemming, like FTS5 unicode61). */
export class PostgresFtsSearch implements SearchProvider {
	readonly name = 'postgres-fts' as const;

	async init(db: Kysely<DB>): Promise<void> {
		await sql`CREATE INDEX IF NOT EXISTS search_documents_fts
			ON search_documents USING gin (to_tsvector('simple', body))`.execute(db);
	}

	upsert(db: Kysely<DB>, doc: SearchDoc, now: string): Promise<void> {
		return upsertDocument(db, doc, now);
	}

	async remove(db: Kysely<DB>, itemId: string): Promise<void> {
		await db.deleteFrom('search_documents').where('item_id', '=', itemId).execute();
	}

	async query(
		db: Kysely<DB>,
		collectionId: string,
		query: string,
		limit: number
	): Promise<string[]> {
		const tokens = queryTokens(query);
		if (!tokens.length) return [];
		const tsq = tokens.map((t) => `${t}:*`).join(' & ');
		const res = await sql<{ item_id: string }>`
			SELECT item_id FROM search_documents
			WHERE collection_id = ${collectionId}
			  AND to_tsvector('simple', body) @@ to_tsquery('simple', ${tsq})
			ORDER BY ts_rank(to_tsvector('simple', body), to_tsquery('simple', ${tsq})) DESC, item_id
			LIMIT ${limit}`.execute(db);
		return res.rows.map((r) => r.item_id);
	}
}
