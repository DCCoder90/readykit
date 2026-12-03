/** Categories (one per item) and tags (many per item). Both are soft-deletable. */
import { z } from 'zod';
import type { Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { assertRead, assertWrite, nowIso, tx, type Access, type Svc } from './context.ts';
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
	return tx(svc, async (s) => {
		const now = nowIso(s);
		const row = {
			id: newId(),
			collection_id: access.collectionId,
			name: data.name,
			color: data.color ?? null,
			created_at: now,
			updated_at: now,
			deleted_at: null
		};
		await s.db.insertInto(TABLE[kind]).values(row).execute();
		await recordHistory(s, access, kind, row.id, 'create', null, row);
		return row;
	});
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
