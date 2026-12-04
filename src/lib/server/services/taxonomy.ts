/** Categories (one per item) and tags (many per item). Both are soft-deletable. */
import { z } from 'zod';
import type { Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { MAX_NEW_TAGS, TAG_NAME_MAX, parseTagValue, tagKey } from '../../tags.ts';
import { assertRead, assertWrite, canWrite, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { reindexItems } from './search.ts';
import { optText, parse, reqText } from './validate.ts';

export type TaxonomyKind = 'category' | 'tag';
const TABLE = { category: 'categories', tag: 'tags' } as const;

const input = z.object({
	name: reqText(80),
	color: optText(20).refine((c) => !c || /^#[0-9a-fA-F]{6}$/.test(c), 'must be #rrggbb')
});

export async function listTaxonomy(
	svc: Svc,
	access: Access,
	kind: TaxonomyKind
): Promise<Row<'categories'>[]> {
	assertRead(access);
	return svc.db
		.selectFrom(TABLE[kind])
		.selectAll()
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.orderBy('name')
		.execute();
}

export async function createTaxonomy(svc: Svc, access: Access, kind: TaxonomyKind, raw: unknown) {
	assertWrite(access);
	const data = parse(input, raw);
	return tx(svc, async (s) => insertTaxonomy(s, access, kind, data));
}

/** Inserts a category/tag and records its history (inside the caller's transaction). */
async function insertTaxonomy(
	svc: Svc,
	access: Access,
	kind: TaxonomyKind,
	data: { name: string; color?: string | null }
) {
	const now = nowIso(svc);
	const row = {
		id: newId(),
		collection_id: access.collectionId,
		name: data.name,
		color: data.color ?? null,
		created_at: now,
		updated_at: now,
		deleted_at: null
	};
	await svc.db.insertInto(TABLE[kind]).values(row).execute();
	await recordHistory(svc, access, kind, row.id, 'create', null, row);
	return row;
}

async function getLive(svc: Svc, access: Access, kind: TaxonomyKind, id: string) {
	const row = await svc.db
		.selectFrom(TABLE[kind])
		.selectAll()
		.where('id', '=', id)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.executeTakeFirst();
	if (!row) throw new AppError('not_found', `${kind} not found`);
	return row;
}

/** Items whose search text mentions this category/tag. */
async function affectedItems(svc: Svc, kind: TaxonomyKind, id: string): Promise<string[]> {
	const rows =
		kind === 'category'
			? await svc.db.selectFrom('items').select('id').where('category_id', '=', id).execute()
			: await svc.db
					.selectFrom('item_tags')
					.select('item_id as id')
					.where('tag_id', '=', id)
					.execute();
	return rows.map((r) => r.id);
}

export async function updateTaxonomy(
	svc: Svc,
	access: Access,
	kind: TaxonomyKind,
	id: string,
	raw: unknown
) {
	assertWrite(access);
	const data = parse(input, raw);
	return tx(svc, async (s) => {
		const before = await getLive(s, access, kind, id);
		const after = { ...before, name: data.name, color: data.color ?? null, updated_at: nowIso(s) };
		await s.db.updateTable(TABLE[kind]).set(after).where('id', '=', id).execute();
		await recordHistory(s, access, kind, id, 'update', before, after);
		await reindexItems(s, await affectedItems(s, kind, id));
		return after;
	});
}

export async function deleteTaxonomy(
	svc: Svc,
	access: Access,
	kind: TaxonomyKind,
	id: string
): Promise<void> {
	assertWrite(access);
	await tx(svc, async (s) => {
		const before = await getLive(s, access, kind, id);
		const now = nowIso(s);
		await s.db
			.updateTable(TABLE[kind])
			.set({ deleted_at: now, updated_at: now })
			.where('id', '=', id)
			.execute();
		await recordHistory(s, access, kind, id, 'delete', before, { ...before, deleted_at: now });
		await reindexItems(s, await affectedItems(s, kind, id));
	});
}

/** Validates that ids are live tags of the collection; returns them de-duplicated. */
export async function assertTags(svc: Svc, access: Access, ids: string[]): Promise<string[]> {
	const unique = [...new Set(ids.filter(Boolean))];
	if (!unique.length) return [];
	const found = await svc.db
		.selectFrom('tags')
		.select('id')
		.where('id', 'in', unique)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.execute();
	if (found.length !== unique.length)
		throw new AppError('validation', 'unknown tag', [{ path: 'tags', message: 'unknown tag' }]);
	return unique;
}

const tagIssue = (message: string) =>
	new AppError('validation', message, [{ path: 'tags', message }]);

/**
 * Tag values from a form or the API → live tag ids of the collection, de-duplicated. A value is
 * an id (checked like `assertTags`) or `new:<name>`: a name reuses the oldest live tag whose name
 * matches it case-, accent- and punctuation-insensitively (`tagKey`), and otherwise creates the
 * tag, when `create` is on and the caller may write (at most `MAX_NEW_TAGS` per call). Runs in
 * the caller's transaction, so an item and the tags made for it are saved together.
 */
export async function resolveTags(
	svc: Svc,
	access: Access,
	values: readonly string[],
	opts: { create: boolean }
): Promise<string[]> {
	const ids: string[] = [];
	const names: string[] = [];
	for (const v of values) {
		const p = parseTagValue(v);
		if (p && 'id' in p) ids.push(p.id);
		else if (p) names.push(p.name);
	}
	const out = await assertTags(svc, access, ids);
	if (names.length) {
		const live = await svc.db
			.selectFrom('tags')
			.select(['id', 'name'])
			.where('collection_id', '=', access.collectionId)
			.where('deleted_at', 'is', null)
			.orderBy('created_at')
			.orderBy('id')
			.execute();
		const byKey = new Map<string, string>();
		for (const t of live) if (!byKey.has(tagKey(t.name))) byKey.set(tagKey(t.name), t.id);
		const missing = new Map<string, string>();
		for (const name of names) {
			const key = tagKey(name);
			const id = byKey.get(key);
			if (id) out.push(id);
			else if (!missing.has(key)) missing.set(key, name);
		}
		if (missing.size) {
			if (!opts.create || !canWrite(access)) throw tagIssue('unknown tag');
			if (missing.size > MAX_NEW_TAGS) throw tagIssue(`at most ${MAX_NEW_TAGS} new tags at a time`);
			for (const name of missing.values()) {
				if (name.length > TAG_NAME_MAX)
					throw tagIssue(`tag names are at most ${TAG_NAME_MAX} characters`);
				out.push((await insertTaxonomy(svc, access, 'tag', { name })).id);
			}
		}
	}
	return [...new Set(out)];
}

export async function assertCategory(
	svc: Svc,
	access: Access,
	id: string | null | undefined
): Promise<string | null> {
	if (!id) return null;
	await getLive(svc, access, 'category', id).catch(() => {
		throw new AppError('validation', 'unknown category', [
			{ path: 'category_id', message: 'unknown category' }
		]);
	});
	return id;
}
