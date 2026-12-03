/**
 * Shopping list (PLAN › Rules › Shopping list): auto rows appear when an item goes below its minimum
 * or gets the restock flag, and are dismissed automatically when that stops being true. Manual rows
 * are whatever people add.
 */
import { z } from 'zod';
import type { Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { assertRead, assertWrite, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { quantities } from './items.ts';
import { roundQty, subQty } from './qty.ts';
import { optDecimal, optId, optText, parse, reqText } from './validate.ts';

export type ShoppingRow = Row<'shopping_list'>;
export type ShoppingStatus = ShoppingRow['status'];
const STATUS = z.enum(['open', 'bought', 'dismissed']);

export interface ShoppingView extends ShoppingRow {
	item_name: string | null;
	item_unit: string | null;
}

export async function listShopping(
	svc: Svc,
	access: Access,
	f: { status?: ShoppingStatus }
): Promise<ShoppingView[]> {
	assertRead(access);
	let q = svc.db
		.selectFrom('shopping_list as s')
		.leftJoin('items as i', 'i.id', 's.item_id')
		.selectAll('s')
		.select(['i.name as item_name', 'i.unit as item_unit'])
		.where('s.collection_id', '=', access.collectionId)
		.where('s.deleted_at', 'is', null);
	if (f.status) q = q.where('s.status', '=', f.status);
	return q.orderBy('s.updated_at', 'desc').execute();
}

const manualInput = z.object({
	text: reqText(300),
	quantity: optDecimal.refine((v) => v === null || v === undefined || v > 0, 'must be more than 0'),
	item_id: optId,
	reason: optText(100)
});

export async function addShopping(svc: Svc, access: Access, raw: unknown): Promise<ShoppingRow> {
	assertWrite(access);
	const data = parse(manualInput, raw);
	return tx(svc, async (s) => {
		if (data.item_id) {
			const item = await s.db
				.selectFrom('items')
				.select('id')
				.where('id', '=', data.item_id)
				.where('collection_id', '=', access.collectionId)
				.where('deleted_at', 'is', null)
				.executeTakeFirst();
			if (!item) throw new AppError('not_found', 'item not found');
		}
		const now = nowIso(s);
		const row: ShoppingRow = {
			id: newId(),
			collection_id: access.collectionId,
			item_id: data.item_id ?? null,
			text: data.text,
			quantity: data.quantity ?? null,
			reason: data.reason ?? null,
			source: 'manual',
			status: 'open',
			created_at: now,
			updated_at: now,
			deleted_at: null
		};
		await s.db.insertInto('shopping_list').values(row).execute();
		await recordHistory(s, access, 'shopping', row.id, 'create', null, row);
		return row;
	});
}

export async function setShoppingStatus(
	svc: Svc,
	access: Access,
	id: string,
	status: unknown
): Promise<void> {
	assertWrite(access);
	const st = parse(STATUS, status);
	await tx(svc, async (s) => {
		const before = await s.db
			.selectFrom('shopping_list')
			.selectAll()
			.where('id', '=', id)
			.where('collection_id', '=', access.collectionId)
			.where('deleted_at', 'is', null)
			.executeTakeFirst();
		if (!before) throw new AppError('not_found', 'shopping row not found');
		const now = nowIso(s);
		await s.db
			.updateTable('shopping_list')
			.set({ status: st, updated_at: now })
			.where('id', '=', id)
			.execute();
		await recordHistory(s, access, 'shopping', id, 'update', before, {
			...before,
			status: st,
			updated_at: now
		});
	});
}

/**
 * Auto rows of the item that a person marked bought/dismissed (and that are still listed). Status
 * changes by people always go through setShoppingStatus, which writes history; the automatic sync
 * never does, so a history entry is what tells the two apart.
 */
async function personClosedAutoRows(svc: Svc, itemId: string): Promise<string[]> {
	const rows = await svc.db
		.selectFrom('shopping_list as s')
		.select('s.id')
		.where('s.item_id', '=', itemId)
		.where('s.source', '=', 'auto')
		.where('s.status', '!=', 'open')
		.where('s.deleted_at', 'is', null)
		.where((eb) =>
			eb.exists(
				eb
					.selectFrom('history as h')
					.select('h.id')
					.where('h.entity_type', '=', 'shopping')
					.whereRef('h.entity_id', '=', 's.id')
			)
		)
		.execute();
	return rows.map((r) => r.id);
}

/** Bring the item's auto row in line with its current need. Called from afterStockChange. */
export async function syncAutoShopping(svc: Svc, access: Access, itemId: string): Promise<void> {
	const item = await svc.db
		.selectFrom('items')
		.select([
			'id',
			'name',
			'tracking',
			'quantity',
			'min_quantity',
			'restock_flag',
			'status',
			'deleted_at'
		])
		.where('id', '=', itemId)
		.executeTakeFirst();
	if (!item) return;
	const open = await svc.db
		.selectFrom('shopping_list')
		.selectAll()
		.where('item_id', '=', itemId)
		.where('source', '=', 'auto')
		.where('status', '=', 'open')
		.where('deleted_at', 'is', null)
		.execute();

	let need: { reason: 'restock_flag' | 'below_min'; quantity: number | null } | null = null;
	if (!item.deleted_at && item.status !== 'retired') {
		const qty = (await quantities(svc, [item])).get(item.id) ?? 0;
		if (item.restock_flag) {
			need = {
				reason: 'restock_flag',
				quantity:
					item.min_quantity !== null && qty < item.min_quantity
						? subQty(item.min_quantity, qty)
						: null
			};
		} else if (item.min_quantity !== null && qty < item.min_quantity) {
			need = { reason: 'below_min', quantity: roundQty(subQty(item.min_quantity, qty)) };
		}
	}
	const now = nowIso(svc);
	const [keep, ...extra] = open;
	for (const r of extra)
		await svc.db
			.updateTable('shopping_list')
			.set({ status: 'dismissed', updated_at: now })
			.where('id', '=', r.id)
			.execute();
	const closedByPerson = await personClosedAutoRows(svc, itemId);
	if (!need) {
		if (keep)
			await svc.db
				.updateTable('shopping_list')
				.set({ status: 'dismissed', updated_at: now })
				.where('id', '=', keep.id)
				.execute();
		// the need is over: rows a person closed stop holding back a future row (D-58)
		if (closedByPerson.length)
			await svc.db
				.updateTable('shopping_list')
				.set({ deleted_at: now, updated_at: now })
				.where('id', 'in', closedByPerson)
				.execute();
		return;
	}
	if (keep) {
		if (keep.reason !== need.reason || keep.quantity !== need.quantity || keep.text !== item.name) {
			await svc.db
				.updateTable('shopping_list')
				.set({ reason: need.reason, quantity: need.quantity, text: item.name, updated_at: now })
				.where('id', '=', keep.id)
				.execute();
		}
		return;
	}
	// a person bought or dismissed this need's row: do not add it again while the need lasts
	if (closedByPerson.length) return;
	await svc.db
		.insertInto('shopping_list')
		.values({
			id: newId(),
			collection_id: access.collectionId,
			item_id: item.id,
			text: item.name,
			quantity: need.quantity,
			reason: need.reason,
			source: 'auto',
			status: 'open',
			created_at: now,
			updated_at: now,
			deleted_at: null
		})
		.execute();
}
