import { sql, type Kysely } from 'kysely';
import type { DB } from '../db/schema.ts';
import { queryTokens, upsertDocument, type SearchDoc, type SearchProvider } from './index.ts';

/** SQLite FTS5 external-content index over `search_documents`, kept in sync by triggers. */
export class SqliteFts5Search implements SearchProvider {
	readonly name = 'sqlite-fts5' as const;

	async init(db: Kysely<DB>): Promise<void> {
		await sql`CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
			body, content='search_documents', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2'
		)`.execute(db);
		await sql`CREATE TRIGGER IF NOT EXISTS search_documents_ai AFTER INSERT ON search_documents BEGIN
			INSERT INTO search_fts(rowid, body) VALUES (new.rowid, new.body);
		END`.execute(db);
		await sql`CREATE TRIGGER IF NOT EXISTS search_documents_ad AFTER DELETE ON search_documents BEGIN
			INSERT INTO search_fts(search_fts, rowid, body) VALUES ('delete', old.rowid, old.body);
		END`.execute(db);
		await sql`CREATE TRIGGER IF NOT EXISTS search_documents_au AFTER UPDATE ON search_documents BEGIN
			INSERT INTO search_fts(search_fts, rowid, body) VALUES ('delete', old.rowid, old.body);
			INSERT INTO search_fts(rowid, body) VALUES (new.rowid, new.body);
		END`.execute(db);
		await sql`INSERT INTO search_fts(search_fts) VALUES ('rebuild')`.execute(db);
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
		const match = tokens.map((t) => `"${t}"*`).join(' AND ');
		const res = await sql<{ item_id: string }>`
			SELECT d.item_id FROM search_fts f
			JOIN search_documents d ON d.rowid = f.rowid
			WHERE search_fts MATCH ${match} AND d.collection_id = ${collectionId}
			ORDER BY f.rank, d.item_id
			LIMIT ${limit}`.execute(db);
		return res.rows.map((r) => r.item_id);
	}
}
