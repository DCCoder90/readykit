/**
 * One search interface, one implementation per database. This directory is the ONLY place where
 * dialect-specific SQL is allowed (PLAN › Dual DB rules).
 *
 * Text is normalised in JS before it reaches either engine (lower-case, diacritics stripped,
 * punctuation -> spaces), so both providers see identical tokens and behave the same way:
 * every query word must match (AND), each as a prefix, case- and accent-insensitive.
 */
import type { Kysely } from 'kysely';
import type { DB } from '../db/schema.ts';
import type { DialectName } from '../db/kysely.ts';
import { SqliteFts5Search } from './sqlite-fts5.ts';
import { PostgresFtsSearch } from './postgres-fts.ts';

export interface SearchDoc {
	itemId: string;
	collectionId: string;
	body: string;
}

export interface SearchProvider {
	readonly name: 'sqlite-fts5' | 'postgres-fts';
	/** Create provider-specific index structures (idempotent) and sync them with search_documents. */
	init(db: Kysely<DB>): Promise<void>;
	upsert(db: Kysely<DB>, doc: SearchDoc, now: string): Promise<void>;
	remove(db: Kysely<DB>, itemId: string): Promise<void>;
	/** Item ids in the collection matching every token of `query`, best first. */
	query(db: Kysely<DB>, collectionId: string, query: string, limit: number): Promise<string[]>;
}

export function normalizeText(s: string): string {
	return s
		.normalize('NFKD')
		.replace(/\p{M}+/gu, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
}

export function queryTokens(query: string): string[] {
	return normalizeText(query).split(' ').filter(Boolean).slice(0, 12);
}

/** Portable upsert of the search document row (shared by both providers). */
export async function upsertDocument(db: Kysely<DB>, doc: SearchDoc, now: string): Promise<void> {
	const body = normalizeText(doc.body);
	await db
		.insertInto('search_documents')
		.values({ item_id: doc.itemId, collection_id: doc.collectionId, body, updated_at: now })
		.onConflict((oc) =>
			oc.column('item_id').doUpdateSet({ body, collection_id: doc.collectionId, updated_at: now })
		)
		.execute();
}

export function createSearchProvider(dialect: DialectName): SearchProvider {
	return dialect === 'sqlite' ? new SqliteFts5Search() : new PostgresFtsSearch();
}
