/** Items: the things being tracked. A kit is an item (is_kit = 1) that holds other items. */
import { sql } from 'kysely';
import { z } from 'zod';
import type { Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { assertRead, assertWrite, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { getLocation, locationPath, subtreeIds, type Location } from './locations.ts';
import { addQty, roundQty } from './qty.ts';
import { reindexItem, reindexItems, searchItemIds } from './search.ts';
import { assertCategory, assertTags, resolveTags } from './taxonomy.ts';
import { newTagValue, splitTagText } from '../../tags.ts';
import { findUnit } from './units.ts';
import { boolish, optDecimal, optId, optInt, optText, parse, reqText } from './validate.ts';
import { afterStockChange } from './hooks.ts';
import { attentionItemIds, type AttentionKind } from './dashboard.ts';

export type Item = Row<'items'>;

const nonNeg = (s: z.ZodType<number | null | undefined>) =>
	s.refine((v) => v === null || v === undefined || v >= 0, 'must not be negative');

export const itemInput = z
	.object({
		name: reqText(200),
		purpose: optText(2000),
		notes: optText(10000),
		category_id: optId,
		location_id: optId,
		parent_item_id: optId,
		unit: z.preprocess((v) => (v === '' || v == null ? 'ea' : v), z.string().trim().min(1).max(30)),
		size_amount: nonNeg(optDecimal),
		size_unit: optText(20),
		tracking: z.enum(['simple', 'batched']).default('simple'),
		quantity: nonNeg(optDecimal),
		min_quantity: nonNeg(optDecimal),
		rotate_window_days: nonNeg(optInt),
		status: z.enum(['active', 'on_order', 'retired']).default('active'),
		restock_flag: boolish.default(false),
		restock_reason: optText(500),
		needs_first_test: boolish.default(false),
		is_kit: boolish.default(false),
		kit_template_id: optId,
		/** used up over time; only consumable items can be used (D-105) */
		consumable: boolish.default(false),
		tags: z
			.preprocess(
				(v): unknown[] => (v == null ? [] : Array.isArray(v) ? (v as unknown[]) : [v]),
				z.array(z.string())
			)
			.default([]),
		/** tag names, comma-separated (the item form without JavaScript, or text not yet entered) */
		tags_text: optText(4000)
	})
	.superRefine((v, ctx) => {
		if (v.location_id && v.parent_item_id) {
			ctx.addIssue({
				code: 'custom',
				path: ['parent_item_id'],
				message: 'an item is either in a location or inside a kit'
			});
		}
		if (v.is_kit && v.consumable) {
			ctx.addIssue({
				code: 'custom',
				path: ['consumable'],
				message: 'a kit is not consumable (its contents can be)'
			});
		}
		if ((v.size_amount ?? null) !== null) {
			if (!v.size_unit || !findUnit(v.size_unit)) {
				ctx.addIssue({
					code: 'custom',
					path: ['size_unit'],
					message: 'choose a unit for the size'
				});
			}
		}
	});
export type ItemInput = z.input<typeof itemInput>;

/** Live (non-trashed) item of the collection, or not_found. */
export async function getItem(svc: Svc, access: Access, id: string): Promise<Item> {
	assertRead(access);
	const row = await svc.db
		.selectFrom('items')
		.selectAll()
		.where('id', '=', id)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.executeTakeFirst();
	if (!row) throw new AppError('not_found', 'item not found');
	return row;
}

/** Current quantity per item: simple = items.quantity; batched = sum of live batches. */
export async function quantities(
	svc: Svc,
	items: Pick<Item, 'id' | 'tracking' | 'quantity'>[]
): Promise<Map<string, number>> {
	const out = new Map<string, number>();
	const batched = items.filter((i) => i.tracking === 'batched').map((i) => i.id);
	for (const i of items) if (i.tracking === 'simple') out.set(i.id, roundQty(i.quantity));
	if (batched.length) {
		const rows = await svc.db
			.selectFrom('batches')
			.select(['item_id', 'quantity'])
			.where('item_id', 'in', batched)
			.where('deleted_at', 'is', null)
			.execute();
		for (const id of batched) out.set(id, 0);
		for (const r of rows) out.set(r.item_id, addQty(out.get(r.item_id) ?? 0, r.quantity));
	}
	return out;
}

export async function quantityOf(
	svc: Svc,
	item: Pick<Item, 'id' | 'tracking' | 'quantity'>
): Promise<number> {
	return (await quantities(svc, [item])).get(item.id) ?? 0;
}

/** Ids of a kit's descendants (contents, contents of nested kits, ...), live or not. */
export async function descendantIds(svc: Svc, itemId: string): Promise<string[]> {
	const out: string[] = [];
	let frontier = [itemId];
	while (frontier.length) {
		const rows = await svc.db
			.selectFrom('items')
			.select('id')
			.where('parent_item_id', 'in', frontier)
			.execute();
		frontier = rows.map((r) => r.id).filter((id) => !out.includes(id) && id !== itemId);
		out.push(...frontier);
	}
	return out;
}

async function assertKitParent(
	svc: Svc,
	access: Access,
	parentId: string | null | undefined,
	selfId?: string
) {
	if (!parentId) return null;
	const parent = await getItem(svc, access, parentId).catch(() => null);
	if (!parent || !parent.is_kit) {
		throw new AppError('validation', 'parent must be a kit', [
			{ path: 'parent_item_id', message: 'not a kit' }
		]);
	}
	if (selfId && (parentId === selfId || (await descendantIds(svc, selfId)).includes(parentId))) {
		throw new AppError('cycle', 'a kit cannot be put inside itself');
	}
	return parentId;
}

async function assertLocation(svc: Svc, access: Access, id: string | null | undefined) {
	if (!id) return null;
	await getLocation(svc, access, id).catch(() => {
		throw new AppError('validation', 'unknown location', [
			{ path: 'location_id', message: 'unknown location' }
		]);
	});
	return id;
}

async function assertTemplate(svc: Svc, access: Access, id: string | null | undefined) {
	if (!id) return null;
	const t = await svc.db
		.selectFrom('kit_templates')
		.select('id')
		.where('id', '=', id)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.executeTakeFirst();
	if (!t)
		throw new AppError('validation', 'unknown kit template', [
			{ path: 'kit_template_id', message: 'unknown template' }
		]);
	return id;
}

async function setTags(svc: Svc, access: Access, itemId: string, tagIds: string[]) {
	await svc.db.deleteFrom('item_tags').where('item_id', '=', itemId).execute();
	if (tagIds.length) {
		await svc.db
			.insertInto('item_tags')
			.values(
				tagIds.map((tag_id) => ({ collection_id: access.collectionId, item_id: itemId, tag_id }))
			)
			.execute();
	}
}

/** The item's tags from the form: ids, `new:<name>` values and the comma-separated names. */
const formTags = (s: Svc, access: Access, data: { tags: string[]; tags_text?: string | null }) =>
	resolveTags(s, access, [...data.tags, ...splitTagText(data.tags_text).map(newTagValue)], {
		create: true
	});

/** An item's current values as `itemInput` (the base a partial update is laid over, D-109). */
export function itemInputFromRow(row: Item, tagIds: string[]): Record<string, unknown> {
	return {
		name: row.name,
		purpose: row.purpose,
		notes: row.notes,
		category_id: row.category_id,
		location_id: row.location_id,
		parent_item_id: row.parent_item_id,
		unit: row.unit,
		size_amount: row.size_amount,
		size_unit: row.size_unit,
		tracking: row.tracking,
		quantity: row.quantity,
		min_quantity: row.min_quantity,
		rotate_window_days: row.rotate_window_days,
		status: row.status,
		restock_flag: !!row.restock_flag,
		restock_reason: row.restock_reason,
		needs_first_test: !!row.needs_first_test,
		is_kit: !!row.is_kit,
		kit_template_id: row.kit_template_id,
		consumable: !!row.consumable,
		tags: tagIds
	};
}

/** The keys a partial update may set (anything else in the body is ignored). */
const PATCHABLE = new Set(Object.keys(itemInput.shape));

/**
 * A partial update (API PATCH, CSV import): keys present in `patch` replace the current values,
 * everything else stays as it is, including a simple item's quantity (D-109).
 */
export async function patchItem(
	svc: Svc,
	access: Access,
	id: string,
	patch: Record<string, unknown>
): Promise<Item> {
	assertWrite(access);
	return tx(svc, async (s) => {
		const before = await getItem(s, access, id);
		const base = itemInputFromRow(before, await tagIdsOf(s, id));
		for (const [k, v] of Object.entries(patch)) if (PATCHABLE.has(k)) base[k] = v;
		// moving into a location takes it out of its kit, and the other way round
		if ('location_id' in patch && patch.location_id && !('parent_item_id' in patch))
			base.parent_item_id = null;
		if ('parent_item_id' in patch && patch.parent_item_id && !('location_id' in patch))
			base.location_id = null;
		return updateItem(s, access, id, base);
	});
}

export async function tagIdsOf(svc: Svc, itemId: string): Promise<string[]> {
	return (
		await svc.db
			.selectFrom('item_tags')
			.select('tag_id')
			.where('item_id', '=', itemId)
			.orderBy('tag_id')
			.execute()
	).map((r) => r.tag_id);
}

export async function createItem(svc: Svc, access: Access, raw: unknown): Promise<Item> {
	assertWrite(access);
	const data = parse(itemInput, raw);
	return tx(svc, async (s) => {
		const now = nowIso(s);
		const tags = await formTags(s, access, data);
		const row: Item = {
			id: newId(),
			collection_id: access.collectionId,
			name: data.name,
			purpose: data.purpose ?? null,
			notes: data.notes ?? null,
			category_id: await assertCategory(s, access, data.category_id),
			location_id: await assertLocation(s, access, data.location_id),
			parent_item_id: await assertKitParent(s, access, data.parent_item_id),
			unit: data.unit,
			size_amount: data.size_amount ?? null,
			size_unit: data.size_amount != null ? (findUnit(data.size_unit)?.code ?? null) : null,
			tracking: data.tracking,
			quantity: data.tracking === 'simple' ? roundQty(data.quantity ?? 0) : 0,
			min_quantity: data.min_quantity ?? null,
			rotate_window_days: data.rotate_window_days ?? null,
			status: data.status,
			restock_flag: data.restock_flag ? 1 : 0,
			restock_reason: data.restock_flag ? (data.restock_reason ?? null) : null,
			needs_first_test: data.needs_first_test ? 1 : 0,
			is_kit: data.is_kit ? 1 : 0,
			kit_template_id: data.is_kit ? await assertTemplate(s, access, data.kit_template_id) : null,
			consumable: data.consumable ? 1 : 0,
			created_at: now,
			updated_at: now,
			deleted_at: null
		};
		await s.db.insertInto('items').values(row).execute();
		await setTags(s, access, row.id, tags);
		await recordHistory(s, access, 'item', row.id, 'create', null, { ...row, tags });
		await reindexItem(s, row.id);
		await afterStockChange(s, access, row.id);
		return row;
	});
}

export async function updateItem(
	svc: Svc,
	access: Access,
	id: string,
	raw: unknown
): Promise<Item> {
	assertWrite(access);
	const data = parse(itemInput, raw);
	return tx(svc, async (s) => {
		const before = await getItem(s, access, id);
		const beforeTags = await tagIdsOf(s, id);
		const tags = await formTags(s, access, data);
		const now = nowIso(s);
		const after: Item = {
			...before,
			name: data.name,
			purpose: data.purpose ?? null,
			notes: data.notes ?? null,
			category_id: await assertCategory(s, access, data.category_id),
			location_id: await assertLocation(s, access, data.location_id),
			parent_item_id: await assertKitParent(s, access, data.parent_item_id, id),
			unit: data.unit,
			size_amount: data.size_amount ?? null,
			size_unit: data.size_amount != null ? (findUnit(data.size_unit)?.code ?? null) : null,
			tracking: data.tracking,
			min_quantity: data.min_quantity ?? null,
			rotate_window_days: data.rotate_window_days ?? null,
			status: data.status,
			restock_flag: data.restock_flag ? 1 : 0,
			restock_reason: data.restock_flag ? (data.restock_reason ?? null) : null,
			needs_first_test: data.needs_first_test ? 1 : 0,
			is_kit: data.is_kit ? 1 : 0,
			kit_template_id: data.is_kit ? await assertTemplate(s, access, data.kit_template_id) : null,
			consumable: data.consumable ? 1 : 0,
			updated_at: now
		};
		if (!after.is_kit && before.is_kit) {
			const contents = await s.db
				.selectFrom('items')
				.select('id')
				.where('parent_item_id', '=', id)
				.where('deleted_at', 'is', null)
				.executeTakeFirst();
			if (contents)
				throw new AppError('conflict', 'empty the kit before turning it into a regular item');
		}
		// Switching tracking keeps the stock: simple -> batched moves the count into a first batch,
		// batched -> simple sums the batches into the item and trashes them.
		if (before.tracking === 'simple' && after.tracking === 'batched') {
			after.quantity = 0;
			if (before.quantity > 0) {
				await s.db
					.insertInto('batches')
					.values({
						id: newId(),
						collection_id: access.collectionId,
						item_id: id,
						quantity: before.quantity,
						acquired_on: null,
						acquired_precision: 'day',
						printed_expiry: null,
						estimated_expiry: null,
						opened_on: null,
						price: null,
						currency: null,
						vendor: null,
						notes: null,
						created_at: now,
						updated_at: now,
						deleted_at: null
					})
					.execute();
			}
		} else if (before.tracking === 'batched' && after.tracking === 'simple') {
			after.quantity = await quantityOf(s, before);
			await s.db
				.updateTable('batches')
				.set({ deleted_at: now, updated_at: now })
				.where('item_id', '=', id)
				.where('deleted_at', 'is', null)
				.execute();
		} else if (after.tracking === 'simple') {
			after.quantity = roundQty(data.quantity ?? 0);
		}
		await s.db.updateTable('items').set(after).where('id', '=', id).execute();
		await setTags(s, access, id, tags);
		const moved =
			before.location_id !== after.location_id || before.parent_item_id !== after.parent_item_id;
		await recordHistory(
			s,
			access,
			'item',
			id,
			moved ? 'move' : 'update',
			{ ...before, tags: beforeTags },
			{ ...after, tags }
		);
		await reindexItems(s, [id, ...(before.name !== after.name ? await descendantIds(s, id) : [])]);
		await afterStockChange(s, access, id);
		return after;
	});
}

/** Most items one bulk tag change may touch (one page of the items list). */
export const BULK_TAG_MAX_ITEMS = 500;

const tagList = z
	.preprocess(
		(v): unknown[] => (v == null ? [] : Array.isArray(v) ? (v as unknown[]) : [v]),
		z.array(z.string().max(200))
	)
	.default([]);
const bulkTagInput = z.object({
	itemIds: z
		.preprocess(
			(v): unknown[] => (v == null ? [] : Array.isArray(v) ? (v as unknown[]) : [v]),
			z.array(z.string().min(1).max(64))
		)
		.pipe(z.array(z.string()).min(1).max(BULK_TAG_MAX_ITEMS)),
	add: tagList,
	remove: tagList
});

/**
 * Adds and removes tags on several items at once. `add` takes tag values like the item form
 * (ids or `new:<name>`, created as needed); `remove` takes ids. A tag in both ends up removed.
 * Each item whose tags change gets one history entry (before and after tags, like `updateItem`).
 */
export async function bulkTagItems(
	svc: Svc,
	access: Access,
	raw: unknown
): Promise<{ changed: number }> {
	assertWrite(access);
	const data = parse(bulkTagInput, raw);
	const itemIds = [...new Set(data.itemIds)];
	return tx(svc, async (s) => {
		const items = await s.db
			.selectFrom('items')
			.selectAll()
			.where('id', 'in', itemIds)
			.where('collection_id', '=', access.collectionId)
			.where('deleted_at', 'is', null)
			.execute();
		if (items.length !== itemIds.length)
			throw new AppError('validation', 'unknown item', [
				{ path: 'itemIds', message: 'unknown item' }
			]);
		const add = await resolveTags(s, access, data.add, { create: true });
		const remove = new Set(await assertTags(s, access, data.remove));
		const current = new Map<string, string[]>(itemIds.map((id) => [id, []]));
		for (const r of await s.db
			.selectFrom('item_tags')
			.select(['item_id', 'tag_id'])
			.where('item_id', 'in', itemIds)
			.execute())
			current.get(r.item_id)?.push(r.tag_id);
		const now = nowIso(s);
		const changed: string[] = [];
		for (const item of items) {
			const before = [...(current.get(item.id) ?? [])].sort();
			const after = [...new Set([...before, ...add])].filter((t) => !remove.has(t)).sort();
			if (before.join() === after.join()) continue;
			const dropped = before.filter((t) => !after.includes(t));
			const added = after.filter((t) => !before.includes(t));
			if (dropped.length)
				await s.db
					.deleteFrom('item_tags')
					.where('item_id', '=', item.id)
					.where('tag_id', 'in', dropped)
					.execute();
			if (added.length)
				await s.db
					.insertInto('item_tags')
					.values(
						added.map((tag_id) => ({
							collection_id: access.collectionId,
							item_id: item.id,
							tag_id
						}))
					)
					.execute();
			await s.db.updateTable('items').set({ updated_at: now }).where('id', '=', item.id).execute();
			await recordHistory(
				s,
				access,
				'item',
				item.id,
				'update',
				{ ...item, tags: before },
				{ ...item, updated_at: now, tags: after }
			);
			changed.push(item.id);
		}
		await reindexItems(s, changed);
		return { changed: changed.length };
	});
}

/** Move an item to a location or into a kit (exactly one, or neither to unplace it). */
export async function moveItem(
	svc: Svc,
	access: Access,
	id: string,
	target: { location_id?: string | null; parent_item_id?: string | null }
): Promise<Item> {
	assertWrite(access);
	return tx(svc, async (s) => {
		const before = await getItem(s, access, id);
		if (target.location_id && target.parent_item_id) {
			throw new AppError('validation', 'an item is either in a location or inside a kit');
		}
		const after: Item = {
			...before,
			location_id: await assertLocation(s, access, target.location_id),
			parent_item_id: await assertKitParent(s, access, target.parent_item_id, id),
			updated_at: nowIso(s)
		};
		await s.db
			.updateTable('items')
			.set({
				location_id: after.location_id,
				parent_item_id: after.parent_item_id,
				updated_at: after.updated_at
			})
			.where('id', '=', id)
			.execute();
		await recordHistory(s, access, 'item', id, 'move', before, after);
		await reindexItem(s, id);
		await afterStockChange(s, access, id);
		return after;
	});
}

const bulkMoveInput = z.object({
	itemIds: bulkTagInput.shape.itemIds,
	/** a location id, or `kit:<id>` for a kit */
	target: z.string().trim().min(1, 'choose where to move them').max(80)
});

/**
 * Moves several items to one location or into one kit (D-110), each like `moveItem` (history,
 * cycle check). Items already there are skipped. All or nothing.
 */
export async function bulkMoveItems(
	svc: Svc,
	access: Access,
	raw: unknown
): Promise<{ moved: number }> {
	assertWrite(access);
	const data = parse(bulkMoveInput, raw);
	const kitId = data.target.startsWith('kit:') ? data.target.slice(4) : null;
	const target = kitId ? { parent_item_id: kitId } : { location_id: data.target };
	return tx(svc, async (s) => {
		let moved = 0;
		for (const id of [...new Set(data.itemIds)]) {
			const item = await getItem(s, access, id);
			if (kitId ? item.parent_item_id === kitId : item.location_id === data.target) continue;
			await moveItem(s, access, id, target);
			moved++;
		}
		return { moved };
	});
}

/**
 * Soft delete. A kit's contents are trashed together with it (same `deleted_at`), so restoring the
 * kit restores exactly the contents that went with it.
 */
export async function deleteItem(svc: Svc, access: Access, id: string): Promise<void> {
	assertWrite(access);
	await tx(svc, async (s) => {
		const before = await getItem(s, access, id);
		const now = nowIso(s);
		const contents = await descendantIds(s, id);
		const live = contents.length
			? (
					await s.db
						.selectFrom('items')
						.select('id')
						.where('id', 'in', contents)
						.where('deleted_at', 'is', null)
						.execute()
				).map((r) => r.id)
			: [];
		await s.db
			.updateTable('items')
			.set({ deleted_at: now, updated_at: now })
			.where('id', 'in', [id, ...live])
			.execute();
		await recordHistory(s, access, 'item', id, 'delete', before, {
			...before,
			deleted_at: now,
			trashed_contents: live
		});
		for (const c of live) await afterStockChange(s, access, c);
		await afterStockChange(s, access, id);
	});
}

export async function restoreItem(svc: Svc, access: Access, id: string): Promise<void> {
	assertWrite(access);
	await tx(svc, async (s) => {
		const before = await s.db
			.selectFrom('items')
			.selectAll()
			.where('id', '=', id)
			.where('collection_id', '=', access.collectionId)
			.where('deleted_at', 'is not', null)
			.executeTakeFirst();
		if (!before) throw new AppError('not_found', 'item not in trash');
		if (before.parent_item_id) {
			const p = await s.db
				.selectFrom('items')
				.select('deleted_at')
				.where('id', '=', before.parent_item_id)
				.executeTakeFirst();
			if (p?.deleted_at) throw new AppError('conflict', 'restore the kit it belongs to first');
		}
		if (before.location_id) {
			const l = await s.db
				.selectFrom('locations')
				.select('deleted_at')
				.where('id', '=', before.location_id)
				.executeTakeFirst();
			if (l?.deleted_at) throw new AppError('conflict', 'restore its location first');
		}
		const now = nowIso(s);
		const together = (await descendantIds(s, id)).length
			? (
					await s.db
						.selectFrom('items')
						.select('id')
						.where('id', 'in', await descendantIds(s, id))
						.where('deleted_at', '=', before.deleted_at)
						.execute()
				).map((r) => r.id)
			: [];
		await s.db
			.updateTable('items')
			.set({ deleted_at: null, updated_at: now })
			.where('id', 'in', [id, ...together])
			.execute();
		await recordHistory(s, access, 'item', id, 'restore', before, {
			...before,
			deleted_at: null,
			restored_contents: together
		});
		for (const c of [id, ...together]) await afterStockChange(s, access, c);
	});
}

// ---------------- reads ----------------

export interface ItemListRow extends Item {
	qty: number;
	location_name: string | null;
	category_name: string | null;
	parent_name: string | null;
}

export interface ItemFilters {
	locationId?: string;
	/** include items in descendant locations (and inside kits located there) */
	subtree?: boolean;
	categoryId?: string;
	tagId?: string;
	/** items that have every one of these tags */
	tagIds?: string[];
	status?: 'active' | 'on_order' | 'retired';
	parentItemId?: string;
	kitsOnly?: boolean;
	/** only consumable (true) or only non-consumable (false) items */
	consumable?: boolean;
	q?: string;
	limit?: number;
	/** only items on this dashboard attention list (same rules as `dashboard()`) */
	attention?: AttentionKind;
	/**
	 * Explicit order. name, updated and location sort in SQL (so the limit keeps the right rows);
	 * quantity, due and expiry in JS. Without it: by name, or by relevance when searching.
	 */
	sort?: ItemSortOption;
}

export type ItemSortKey = 'name' | 'quantity' | 'due' | 'expiry' | 'updated' | 'location';
export interface ItemSortOption {
	key: ItemSortKey;
	dir: 'asc' | 'desc';
}

export interface DueExpiry {
	/** soonest next due date of the item's live inspection points */
	next_due: string | null;
	/** earliest effective expiry of the item's live batches with quantity > 0 */
	earliest_expiry: string | null;
}

/** Next due date and earliest expiry per item (items with neither are absent). */
export async function itemDueExpiry(
	svc: Svc,
	access: Access,
	ids: string[]
): Promise<Map<string, DueExpiry>> {
	assertRead(access);
	const out = new Map<string, DueExpiry>();
	if (!ids.length) return out;
	const get = (id: string) => {
		let v = out.get(id);
		if (!v) out.set(id, (v = { next_due: null, earliest_expiry: null }));
		return v;
	};
	const min = (a: string | null, b: string | null) => (a === null || (b !== null && b < a) ? b : a);
	for (let i = 0; i < ids.length; i += 500) {
		const chunk = ids.slice(i, i + 500);
		const points = await svc.db
			.selectFrom('inspection_points')
			.select(['item_id', 'next_due'])
			.where('collection_id', '=', access.collectionId)
			.where('item_id', 'in', chunk)
			.where('deleted_at', 'is', null)
			.where('next_due', 'is not', null)
			.execute();
		for (const p of points) get(p.item_id).next_due = min(get(p.item_id).next_due, p.next_due);
		const batches = await svc.db
			.selectFrom('batches')
			.select(['item_id', 'printed_expiry', 'estimated_expiry'])
			.where('collection_id', '=', access.collectionId)
			.where('item_id', 'in', chunk)
			.where('deleted_at', 'is', null)
			.where('quantity', '>', 0)
			.execute();
		for (const b of batches) {
			const e = b.printed_expiry ?? b.estimated_expiry ?? null;
			if (e) get(b.item_id).earliest_expiry = min(get(b.item_id).earliest_expiry, e);
		}
	}
	return out;
}

const byText = (a: string | null, b: string | null) =>
	(a ?? '').localeCompare(b ?? '', 'en', { sensitivity: 'base', numeric: true });

/** Sort list rows in JS; empty values (no due date, no expiry, no location) go last either way. */
async function sortRows(
	svc: Svc,
	access: Access,
	rows: ItemListRow[],
	sort: ItemSortOption
): Promise<ItemListRow[]> {
	const sign = sort.dir === 'asc' ? 1 : -1;
	let value: (r: ItemListRow) => string | number | null;
	if (sort.key === 'quantity') value = (r) => r.qty;
	else if (sort.key === 'updated') value = (r) => r.updated_at;
	else if (sort.key === 'location') value = (r) => r.location_name;
	else if (sort.key === 'name') value = (r) => r.name;
	else {
		const de = await itemDueExpiry(
			svc,
			access,
			rows.map((r) => r.id)
		);
		const field = sort.key === 'due' ? 'next_due' : 'earliest_expiry';
		value = (r) => de.get(r.id)?.[field] ?? null;
	}
	return [...rows].sort((a, b) => {
		const va = value(a);
		const vb = value(b);
		if (va !== vb) {
			if (va === null) return 1;
			if (vb === null) return -1;
			const c =
				typeof va === 'number' && typeof vb === 'number' ? va - vb : byText(String(va), String(vb));
			if (c) return sign * c;
		}
		return byText(a.name, b.name) || a.id.localeCompare(b.id);
	});
}

export async function listItems(
	svc: Svc,
	access: Access,
	f: ItemFilters = {}
): Promise<ItemListRow[]> {
	assertRead(access);
	let ids: string[] | undefined;
	if (f.q && f.q.trim()) {
		ids = await searchItemIds(svc, access, f.q, f.limit ?? 200);
		if (!ids.length) return [];
	}
	let only: string[] | undefined;
	if (f.attention) {
		const set = await attentionItemIds(svc, access, f.attention);
		only = ids ? ids.filter((id) => set.has(id)) : [...set];
		if (!only.length) return [];
	}
	let q = svc.db
		.selectFrom('items as i')
		.leftJoin('locations as l', 'l.id', 'i.location_id')
		.leftJoin('categories as c', (j) =>
			j.onRef('c.id', '=', 'i.category_id').on('c.deleted_at', 'is', null)
		)
		.leftJoin('items as p', 'p.id', 'i.parent_item_id')
		.selectAll('i')
		.select(['l.name as location_name', 'c.name as category_name', 'p.name as parent_name'])
		.where('i.collection_id', '=', access.collectionId)
		.where('i.deleted_at', 'is', null);
	if (ids) q = q.where('i.id', 'in', ids);
	if (only) q = q.where('i.id', 'in', only);
	if (f.locationId) {
		const locs = f.subtree ? await subtreeIds(svc, access, f.locationId) : [f.locationId];
		q = q.where('i.location_id', 'in', locs);
	}
	if (f.categoryId) q = q.where('i.category_id', '=', f.categoryId);
	for (const tagId of new Set([...(f.tagId ? [f.tagId] : []), ...(f.tagIds ?? [])])) {
		q = q.where((eb) =>
			eb.exists(
				eb
					.selectFrom('item_tags as t')
					.select('t.item_id')
					.whereRef('t.item_id', '=', 'i.id')
					.where('t.tag_id', '=', tagId)
			)
		);
	}
	if (f.status) q = q.where('i.status', '=', f.status);
	if (f.parentItemId) q = q.where('i.parent_item_id', '=', f.parentItemId);
	if (f.kitsOnly) q = q.where('i.is_kit', '=', 1);
	if (f.consumable !== undefined) q = q.where('i.consumable', '=', f.consumable ? 1 : 0);
	const s = f.sort;
	if (s?.key === 'updated') q = q.orderBy('i.updated_at', s.dir);
	else if (s?.key === 'location')
		// rows without a location last on both engines
		q = q.orderBy(sql`case when l.name is null then 1 else 0 end`).orderBy('l.name', s.dir);
	const rows = await q
		.orderBy('i.name', s?.key === 'name' ? s.dir : 'asc')
		.limit(f.limit ?? 500)
		.execute();
	let result = rows;
	if (f.locationId && f.subtree) {
		// kits located in the subtree carry their contents with them
		const kitIds = rows.filter((r) => r.is_kit).map((r) => r.id);
		const nested: typeof rows = [];
		for (const k of kitIds) {
			const d = await descendantIds(svc, k);
			if (d.length) {
				nested.push(
					...(await svc.db
						.selectFrom('items as i')
						.leftJoin('locations as l', 'l.id', 'i.location_id')
						.leftJoin('categories as c', (j) =>
							j.onRef('c.id', '=', 'i.category_id').on('c.deleted_at', 'is', null)
						)
						.leftJoin('items as p', 'p.id', 'i.parent_item_id')
						.selectAll('i')
						.select(['l.name as location_name', 'c.name as category_name', 'p.name as parent_name'])
						.where('i.id', 'in', d)
						.where('i.deleted_at', 'is', null)
						.execute())
				);
			}
		}
		const seen = new Set(rows.map((r) => r.id));
		result = [...rows, ...nested.filter((n) => !seen.has(n.id))];
	}
	if (ids) {
		const order = new Map(ids.map((id, i) => [id, i]));
		result = [...result].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
	}
	const qty = await quantities(svc, result);
	const out = result.map((r) => ({ ...r, qty: qty.get(r.id) ?? 0 }));
	return s ? sortRows(svc, access, out, s) : out;
}

export interface ItemDetail {
	item: Item;
	qty: number;
	tags: { id: string; name: string; color: string | null }[];
	category: { id: string; name: string } | null;
	locationPath: Location[];
	parent: { id: string; name: string } | null;
}

export async function getItemDetail(svc: Svc, access: Access, id: string): Promise<ItemDetail> {
	const item = await getItem(svc, access, id);
	const tags = await svc.db
		.selectFrom('item_tags as it')
		.innerJoin('tags as t', 't.id', 'it.tag_id')
		.select(['t.id', 't.name', 't.color'])
		.where('it.item_id', '=', id)
		.where('t.deleted_at', 'is', null)
		.orderBy('t.name')
		.execute();
	const category = item.category_id
		? ((await svc.db
				.selectFrom('categories')
				.select(['id', 'name'])
				.where('id', '=', item.category_id)
				.where('deleted_at', 'is', null)
				.executeTakeFirst()) ?? null)
		: null;
	const parent = item.parent_item_id
		? ((await svc.db
				.selectFrom('items')
				.select(['id', 'name'])
				.where('id', '=', item.parent_item_id)
				.executeTakeFirst()) ?? null)
		: null;
	// an item inside a kit lives wherever the (outermost) kit lives
	let locId = item.location_id;
	let cur = item;
	const seen = new Set<string>();
	while (!locId && cur.parent_item_id && !seen.has(cur.parent_item_id)) {
		seen.add(cur.parent_item_id);
		const p = await svc.db
			.selectFrom('items')
			.selectAll()
			.where('id', '=', cur.parent_item_id)
			.executeTakeFirst();
		if (!p) break;
		cur = p;
		locId = p.location_id;
	}
	return {
		item,
		qty: await quantityOf(svc, item),
		tags,
		category,
		locationPath: locId ? await locationPath(svc, access, locId) : [],
		parent
	};
}

const restockInput = z.object({
	// required and strictly boolean: a missing or misspelt flag must not silently clear it
	restock_flag: z.boolean(),
	restock_reason: optText(500)
});

/** Flag (or clear) "needs restocking" with a reason (API: flag restock). */
export async function setRestock(
	svc: Svc,
	access: Access,
	id: string,
	raw: unknown
): Promise<Item> {
	assertWrite(access);
	const data = parse(restockInput, raw);
	return tx(svc, async (s) => {
		const before = await getItem(s, access, id);
		const after: Item = {
			...before,
			restock_flag: data.restock_flag ? 1 : 0,
			restock_reason: data.restock_flag ? (data.restock_reason ?? null) : null,
			updated_at: nowIso(s)
		};
		await s.db
			.updateTable('items')
			.set({
				restock_flag: after.restock_flag,
				restock_reason: after.restock_reason,
				updated_at: after.updated_at
			})
			.where('id', '=', id)
			.execute();
		await recordHistory(s, access, 'item', id, 'update', before, after);
		await afterStockChange(s, access, id);
		return after;
	});
}
