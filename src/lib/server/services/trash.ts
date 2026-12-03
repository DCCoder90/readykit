/**
 * Trash bin: everything deletable is soft-deleted first. The trash page restores or purges.
 * Purge is a hard delete and also removes the files from storage (after the transaction commits).
 */
import type { Kysely } from 'kysely';
import type { DB } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { assertWrite, assertRead, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { descendantIds, restoreItem } from './items.ts';
import { reindexItem, reindexItems } from './search.ts';
import { afterStockChange } from './hooks.ts';
import { recomputeDue } from './inspections.ts';

export type TrashType =
	| 'item'
	| 'location'
	| 'batch'
	| 'attachment'
	| 'category'
	| 'tag'
	| 'inspection_point'
	| 'kit_template'
	| 'group';
export const TRASH_TYPES: TrashType[] = [
	'item',
	'location',
	'batch',
	'attachment',
	'category',
	'tag',
	'inspection_point',
	'kit_template',
	'group'
];

export interface TrashEntry {
	type: TrashType;
	id: string;
	name: string;
	deleted_at: string;
	/** e.g. the item a batch belongs to */
	context: string | null;
	/** kit contents trashed together with this kit */
	contents: number;
}

export async function listTrash(svc: Svc, access: Access): Promise<TrashEntry[]> {
	assertRead(access);
	const c = access.collectionId;
	const out: TrashEntry[] = [];

	const items = await svc.db
		.selectFrom('items as i')
		.leftJoin('items as p', 'p.id', 'i.parent_item_id')
		.select([
			'i.id',
			'i.name',
			'i.deleted_at',
			'p.name as parent_name',
			'p.deleted_at as parent_deleted_at'
		])
		.where('i.collection_id', '=', c)
		.where('i.deleted_at', 'is not', null)
		.execute();
	for (const i of items) {
		// contents trashed together with their kit are listed under the kit
		if (i.parent_deleted_at && i.parent_deleted_at === i.deleted_at) continue;
		const contents = items.filter((x) => x.deleted_at === i.deleted_at && x.id !== i.id).length;
		out.push({
			type: 'item',
			id: i.id,
			name: i.name,
			deleted_at: i.deleted_at as string,
			context: i.parent_name,
			contents
		});
	}
	const locations = await svc.db
		.selectFrom('locations')
		.select(['id', 'name', 'deleted_at'])
		.where('collection_id', '=', c)
		.where('deleted_at', 'is not', null)
		.execute();
	for (const l of locations)
		out.push({
			type: 'location',
			id: l.id,
			name: l.name,
			deleted_at: l.deleted_at as string,
			context: null,
			contents: 0
		});

	const batches = await svc.db
		.selectFrom('batches as b')
		.innerJoin('items as i', 'i.id', 'b.item_id')
		.select([
			'b.id',
			'b.quantity',
			'b.printed_expiry',
			'b.estimated_expiry',
			'b.deleted_at',
			'i.name as item_name',
			'i.deleted_at as item_deleted'
		])
		.where('b.collection_id', '=', c)
		.where('b.deleted_at', 'is not', null)
		.execute();
	for (const b of batches) {
		if (b.item_deleted) continue; // goes with the item
		out.push({
			type: 'batch',
			id: b.id,
			name: `${b.quantity}${(b.printed_expiry ?? b.estimated_expiry) ? ` · ${b.printed_expiry ?? b.estimated_expiry}` : ''}`,
			deleted_at: b.deleted_at as string,
			context: b.item_name,
			contents: 0
		});
	}
	const atts = await svc.db
		.selectFrom('attachments')
		.select(['id', 'filename', 'deleted_at', 'owner_type'])
		.where('collection_id', '=', c)
		.where('deleted_at', 'is not', null)
		.execute();
	for (const a of atts)
		out.push({
			type: 'attachment',
			id: a.id,
			name: a.filename,
			deleted_at: a.deleted_at as string,
			context: a.owner_type,
			contents: 0
		});

	for (const kind of ['category', 'tag'] as const) {
		const rows = await svc.db
			.selectFrom(kind === 'category' ? 'categories' : 'tags')
			.select(['id', 'name', 'deleted_at'])
			.where('collection_id', '=', c)
			.where('deleted_at', 'is not', null)
			.execute();
		for (const r of rows)
			out.push({
				type: kind,
				id: r.id,
				name: r.name,
				deleted_at: r.deleted_at as string,
				context: null,
				contents: 0
			});
	}
	const points = await svc.db
		.selectFrom('inspection_points as p')
		.innerJoin('items as i', 'i.id', 'p.item_id')
		.select([
			'p.id',
			'p.name',
			'p.deleted_at',
			'i.name as item_name',
			'i.deleted_at as item_deleted'
		])
		.where('p.collection_id', '=', c)
		.where('p.deleted_at', 'is not', null)
		.execute();
	for (const p of points) {
		if (p.item_deleted) continue; // goes with the item
		out.push({
			type: 'inspection_point',
			id: p.id,
			name: p.name,
			deleted_at: p.deleted_at as string,
			context: p.item_name,
			contents: 0
		});
	}
	const templates = await svc.db
		.selectFrom('kit_templates')
		.select(['id', 'name', 'deleted_at'])
		.where('collection_id', '=', c)
		.where('deleted_at', 'is not', null)
		.execute();
	for (const t of templates)
		out.push({
			type: 'kit_template',
			id: t.id,
			name: t.name,
			deleted_at: t.deleted_at as string,
			context: null,
			contents: 0
		});
	const groups = await svc.db
		.selectFrom('groups')
		.select(['id', 'name', 'deleted_at'])
		.where('collection_id', '=', c)
		.where('deleted_at', 'is not', null)
		.execute();
	for (const g of groups)
		out.push({
			type: 'group',
			id: g.id,
			name: g.name,
			deleted_at: g.deleted_at as string,
			context: null,
			contents: 0
		});
	return out.sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
}

type SimpleTable =
	| 'locations'
	| 'batches'
	| 'attachments'
	| 'categories'
	| 'tags'
	| 'inspection_points'
	| 'kit_templates'
	| 'groups';
const TABLE: Record<Exclude<TrashType, 'item'>, SimpleTable> = {
	location: 'locations',
	batch: 'batches',
	attachment: 'attachments',
	category: 'categories',
	tag: 'tags',
	inspection_point: 'inspection_points',
	kit_template: 'kit_templates',
	group: 'groups'
};

async function trashed(svc: Svc, access: Access, table: SimpleTable, id: string) {
	const row = await svc.db
		.selectFrom(table)
		.selectAll()
		.where('id', '=', id)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is not', null)
		.executeTakeFirst();
	if (!row) throw new AppError('not_found', 'not in trash');
	return row;
}

export async function restoreFromTrash(
	svc: Svc,
	access: Access,
	type: TrashType,
	id: string
): Promise<void> {
	assertWrite(access);
	if (type === 'item') return restoreItem(svc, access, id);
	await tx(svc, async (s) => {
		const table = TABLE[type];
		const before = await trashed(s, access, table, id);
		if (type === 'location') {
			const parentId = (before as { parent_id: string | null }).parent_id;
			if (parentId) {
				const p = await s.db
					.selectFrom('locations')
					.select('deleted_at')
					.where('id', '=', parentId)
					.executeTakeFirst();
				if (p?.deleted_at) throw new AppError('conflict', 'restore the parent location first');
			}
		}
		if (type === 'batch' || type === 'inspection_point') {
			const itemId = (before as { item_id: string }).item_id;
			const i = await s.db
				.selectFrom('items')
				.select('deleted_at')
				.where('id', '=', itemId)
				.executeTakeFirst();
			if (i?.deleted_at) throw new AppError('conflict', 'restore the item first');
		}
		await s.db
			.updateTable(table)
			.set({ deleted_at: null, updated_at: nowIso(s) })
			.where('id', '=', id)
			.execute();
		await recordHistory(s, access, type, id, 'restore', before, {
			...before,
			deleted_at: null
		});
		if (type === 'batch') {
			const itemId = (before as { item_id: string }).item_id;
			await reindexItem(s, itemId);
			await afterStockChange(s, access, itemId);
		}
		if (type === 'inspection_point') await recomputeDue(s, id);
		if (type === 'category') {
			await reindexItems(
				s,
				(await s.db.selectFrom('items').select('id').where('category_id', '=', id).execute()).map(
					(r) => r.id
				)
			);
		}
		if (type === 'tag') {
			await reindexItems(
				s,
				(
					await s.db.selectFrom('item_tags').select('item_id').where('tag_id', '=', id).execute()
				).map((r) => r.item_id)
			);
		}
	});
}

/** Delete attachment rows of the given owners; returns their storage keys. */
async function purgeAttachmentsOf(db: Kysely<DB>, ownerIds: string[]): Promise<string[]> {
	if (!ownerIds.length) return [];
	const rows = await db
		.selectFrom('attachments')
		.select(['id', 'storage_key', 'thumb_key'])
		.where('owner_id', 'in', ownerIds)
		.execute();
	if (rows.length)
		await db
			.deleteFrom('attachments')
			.where(
				'id',
				'in',
				rows.map((r) => r.id)
			)
			.execute();
	return rows.flatMap((r) => [r.storage_key, r.thumb_key].filter((k): k is string => !!k));
}

/** Hard-delete items (and everything hanging off them). Returns storage keys to delete. */
export async function purgeItemsHard(svc: Svc, ids: string[]): Promise<string[]> {
	if (!ids.length) return [];
	const db = svc.db;
	const keys: string[] = [];
	const batchIds = (
		await db.selectFrom('batches').select('id').where('item_id', 'in', ids).execute()
	).map((r) => r.id);
	const pointIds = (
		await db.selectFrom('inspection_points').select('id').where('item_id', 'in', ids).execute()
	).map((r) => r.id);
	const inspIds = (
		await db.selectFrom('inspections').select('id').where('item_id', 'in', ids).execute()
	).map((r) => r.id);
	keys.push(...(await purgeAttachmentsOf(db, [...ids, ...batchIds, ...inspIds])));
	await db.deleteFrom('usage').where('item_id', 'in', ids).execute();
	if (inspIds.length) await db.deleteFrom('inspections').where('id', 'in', inspIds).execute();
	if (pointIds.length)
		await db.deleteFrom('inspection_points').where('id', 'in', pointIds).execute();
	if (batchIds.length) await db.deleteFrom('batches').where('id', 'in', batchIds).execute();
	await db.deleteFrom('item_tags').where('item_id', 'in', ids).execute();
	await db.deleteFrom('item_barcodes').where('item_id', 'in', ids).execute();
	await db.deleteFrom('group_members').where('item_id', 'in', ids).execute();
	await db.deleteFrom('shopping_list').where('item_id', 'in', ids).execute();
	await db.deleteFrom('search_documents').where('item_id', 'in', ids).execute();
	// children first (parent_item_id FK)
	const remaining = new Set(ids);
	while (remaining.size) {
		const leaves = (
			await db
				.selectFrom('items')
				.select('id')
				.where('id', 'in', [...remaining])
				.where((eb) =>
					eb.not(
						eb.exists(
							eb
								.selectFrom('items as c')
								.select('c.id')
								.whereRef('c.parent_item_id', '=', 'items.id')
						)
					)
				)
				.execute()
		).map((r) => r.id);
		if (!leaves.length) throw new Error('purge: could not order kit contents');
		await db.deleteFrom('items').where('id', 'in', leaves).execute();
		leaves.forEach((l) => remaining.delete(l));
	}
	return keys;
}

export async function purgeFromTrash(
	svc: Svc,
	access: Access,
	type: TrashType,
	id: string
): Promise<void> {
	assertWrite(access);
	const keys = await tx(svc, async (s): Promise<string[]> => {
		if (type === 'item') {
			const item = await s.db
				.selectFrom('items')
				.selectAll()
				.where('id', '=', id)
				.where('collection_id', '=', access.collectionId)
				.where('deleted_at', 'is not', null)
				.executeTakeFirst();
			if (!item) throw new AppError('not_found', 'not in trash');
			const all = [id, ...(await descendantIds(s, id))];
			const live = await s.db
				.selectFrom('items')
				.select('id')
				.where('id', 'in', all)
				.where('deleted_at', 'is', null)
				.executeTakeFirst();
			if (live) throw new AppError('has_trashed_dependents', 'the kit still has live contents');
			const k = await purgeItemsHard(s, all);
			await recordHistory(s, access, 'item', id, 'purge', item, null);
			return k;
		}
		const table = TABLE[type];
		const before = await trashed(s, access, table, id);
		let k: string[] = [];
		if (type === 'location') {
			const child = await s.db
				.selectFrom('locations')
				.select('id')
				.where('parent_id', '=', id)
				.executeTakeFirst();
			const item = await s.db
				.selectFrom('items')
				.select('id')
				.where('location_id', '=', id)
				.executeTakeFirst();
			if (child || item)
				throw new AppError('has_trashed_dependents', 'purge or move what was inside it first');
			k = await purgeAttachmentsOf(s.db, [id]);
			await s.db.deleteFrom('locations').where('id', '=', id).execute();
		} else if (type === 'batch') {
			await s.db.updateTable('usage').set({ batch_id: null }).where('batch_id', '=', id).execute();
			k = await purgeAttachmentsOf(s.db, [id]);
			await s.db.deleteFrom('batches').where('id', '=', id).execute();
		} else if (type === 'attachment') {
			const a = before as { storage_key: string; thumb_key: string | null };
			k = [a.storage_key, a.thumb_key].filter((x): x is string => !!x);
			await s.db.deleteFrom('attachments').where('id', '=', id).execute();
		} else if (type === 'category') {
			const affected = (
				await s.db.selectFrom('items').select('id').where('category_id', '=', id).execute()
			).map((r) => r.id);
			await s.db
				.updateTable('items')
				.set({ category_id: null })
				.where('category_id', '=', id)
				.execute();
			await s.db.deleteFrom('categories').where('id', '=', id).execute();
			await reindexItems(s, affected);
		} else if (type === 'inspection_point') {
			const inspIds = (
				await s.db.selectFrom('inspections').select('id').where('point_id', '=', id).execute()
			).map((r) => r.id);
			k = await purgeAttachmentsOf(s.db, inspIds);
			if (inspIds.length) await s.db.deleteFrom('inspections').where('id', 'in', inspIds).execute();
			await s.db.deleteFrom('inspection_points').where('id', '=', id).execute();
		} else if (type === 'group') {
			await s.db.deleteFrom('group_members').where('group_id', '=', id).execute();
			await s.db.deleteFrom('groups').where('id', '=', id).execute();
		} else if (type === 'kit_template') {
			await s.db
				.updateTable('items')
				.set({ kit_template_id: null })
				.where('kit_template_id', '=', id)
				.execute();
			await s.db.deleteFrom('kit_template_lines').where('template_id', '=', id).execute();
			await s.db.deleteFrom('kit_templates').where('id', '=', id).execute();
		} else if (type === 'tag') {
			await s.db.deleteFrom('item_tags').where('tag_id', '=', id).execute();
			await s.db.deleteFrom('tags').where('id', '=', id).execute();
		}
		await recordHistory(s, access, type, id, 'purge', before, null);
		return k;
	});
	for (const key of keys) await svc.storage.delete(key);
}
