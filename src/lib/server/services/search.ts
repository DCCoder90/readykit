/** Builds each item's search text and runs searches through the SearchProvider. */
import { nowIso, assertRead, type Access, type Svc } from './context.ts';

async function buildBody(
	svc: Svc,
	itemId: string
): Promise<{ collectionId: string; body: string } | null> {
	const item = await svc.db
		.selectFrom('items as i')
		.leftJoin('categories as c', (j) =>
			j.onRef('c.id', '=', 'i.category_id').on('c.deleted_at', 'is', null)
		)
		.leftJoin('items as p', 'p.id', 'i.parent_item_id')
		.select([
			'i.collection_id',
			'i.name',
			'i.purpose',
			'i.notes',
			'i.unit',
			'i.location_id',
			'c.name as category',
			'p.name as parent_name'
		])
		.where('i.id', '=', itemId)
		.executeTakeFirst();
	if (!item) return null;
	const tags = await svc.db
		.selectFrom('item_tags as it')
		.innerJoin('tags as t', 't.id', 'it.tag_id')
		.select('t.name')
		.where('it.item_id', '=', itemId)
		.where('t.deleted_at', 'is', null)
		.execute();
	const barcodes = await svc.db
		.selectFrom('item_barcodes')
		.select('code')
		.where('item_id', '=', itemId)
		.where('deleted_at', 'is', null)
		.execute();
	const batches = await svc.db
		.selectFrom('batches')
		.select(['vendor', 'notes'])
		.where('item_id', '=', itemId)
		.where('deleted_at', 'is', null)
		.execute();
	const locations: string[] = [];
	let loc = item.location_id;
	const seen = new Set<string>();
	while (loc && !seen.has(loc)) {
		seen.add(loc);
		const l = await svc.db
			.selectFrom('locations')
			.select(['name', 'parent_id'])
			.where('id', '=', loc)
			.executeTakeFirst();
		if (!l) break;
		locations.push(l.name);
		loc = l.parent_id;
	}
	const parts = [
		item.name,
		item.purpose,
		item.notes,
		item.unit,
		item.category,
		item.parent_name,
		...tags.map((t) => t.name),
		...barcodes.map((b) => b.code),
		...batches.flatMap((b) => [b.vendor, b.notes]),
		...locations
	];
	return { collectionId: item.collection_id, body: parts.filter(Boolean).join(' ') };
}

export async function reindexItem(svc: Svc, itemId: string): Promise<void> {
	const doc = await buildBody(svc, itemId);
	if (!doc) return svc.search.remove(svc.db, itemId);
	await svc.search.upsert(svc.db, { itemId, ...doc }, nowIso(svc));
}

export async function reindexItems(svc: Svc, ids: string[]): Promise<void> {
	for (const id of new Set(ids)) await reindexItem(svc, id);
}

/** Rebuild every document (used after a restore). */
export async function reindexAll(svc: Svc): Promise<void> {
	const ids = await svc.db.selectFrom('items').select('id').execute();
	await reindexItems(
		svc,
		ids.map((r) => r.id)
	);
}

/** Item ids matching the query, best first, excluding trashed items. */
export async function searchItemIds(
	svc: Svc,
	access: Access,
	query: string,
	limit = 50
): Promise<string[]> {
	assertRead(access);
	const ids = await svc.search.query(svc.db, access.collectionId, query, limit * 2);
	if (!ids.length) return [];
	const live = new Set(
		(
			await svc.db
				.selectFrom('items')
				.select('id')
				.where('id', 'in', ids)
				.where('collection_id', '=', access.collectionId)
				.where('deleted_at', 'is', null)
				.execute()
		).map((r) => r.id)
	);
	return ids.filter((id) => live.has(id)).slice(0, limit);
}
