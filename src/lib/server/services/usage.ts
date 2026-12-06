/**
 * The "Use" action (PLAN › Rules › Use / rotate). On batched items the person always chooses the
 * batch(es) explicitly; there is no default batch.
 */
import { z } from 'zod';
import type { Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { assertRead, assertWrite, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { getItem } from './items.ts';
import { afterStockChange } from './hooks.ts';
import { addShopping } from './shopping.ts';
import { addQty, roundQty, subQty } from './qty.ts';
import { boolish, optDecimal, optText, parse } from './validate.ts';

export const USAGE_REASONS = [
	'trip',
	'rotation',
	'expired_disposed',
	'damaged',
	'given_away',
	'other'
] as const;

const positive = optDecimal.refine(
	(v) => v === null || v === undefined || v > 0,
	'must be more than 0'
);

export const useInput = z.object({
	reason: z.enum(USAGE_REASONS),
	note: optText(1000),
	quantity: positive,
	lines: z
		.array(
			z.object({
				batch_id: z.preprocess((v) => (v == null ? '' : v), z.string().trim()),
				quantity: positive
			})
		)
		.optional(),
	add_to_shopping: boolish.default(false)
});

export type Usage = Row<'usage'>;

export async function useItem(
	svc: Svc,
	access: Access,
	itemId: string,
	raw: unknown
): Promise<Usage[]> {
	assertWrite(access);
	const data = parse(useInput, raw);
	return tx(svc, async (s) => {
		// Postgres: lock the item row so concurrent uses cannot both pass the stock check
		// (SQLite transactions already serialize writers).
		if (s.dialect === 'postgres') {
			await s.db.selectFrom('items').select('id').where('id', '=', itemId).forUpdate().execute();
		}
		const item = await getItem(s, access, itemId);
		if (!item.consumable)
			throw new AppError('validation', 'this item is not consumable', [
				{ path: 'consumable', message: 'mark the item consumable to use it' }
			]);
		const now = nowIso(s);
		const rows: Usage[] = [];
		const base = {
			collection_id: access.collectionId,
			item_id: item.id,
			reason: data.reason,
			note: data.note ?? null,
			at: now,
			user_id: access.userId,
			created_at: now,
			updated_at: now,
			deleted_at: null
		};
		// lines without a quantity are blank rows of the form: ignored
		const lines = (data.lines ?? []).filter((l) => l.quantity !== null && l.quantity !== undefined);

		if (item.tracking === 'batched') {
			if (!lines.length || lines.some((l) => !l.batch_id)) {
				throw new AppError('batch_required', 'choose the batch(es) you used');
			}
			if (new Set(lines.map((l) => l.batch_id)).size !== lines.length) {
				throw new AppError('validation', 'each batch once', [
					{ path: 'lines', message: 'a batch is listed twice' }
				]);
			}
			for (const l of lines) {
				const b = await s.db
					.selectFrom('batches')
					.selectAll()
					.where('id', '=', l.batch_id)
					.where('item_id', '=', item.id)
					.where('deleted_at', 'is', null)
					.$if(s.dialect === 'postgres', (q) => q.forUpdate())
					.executeTakeFirst();
				if (!b) throw new AppError('not_found', 'batch not found on this item');
				const qty = l.quantity as number;
				if (qty > b.quantity + 1e-9)
					throw new AppError('insufficient_quantity', 'more than the batch holds');
				await s.db
					.updateTable('batches')
					.set({ quantity: roundQty(subQty(b.quantity, qty)), updated_at: now })
					.where('id', '=', b.id)
					.execute();
				const u: Usage = { ...base, id: newId(), batch_id: b.id, quantity: qty };
				await s.db.insertInto('usage').values(u).execute();
				rows.push(u);
			}
		} else {
			if (
				(data.lines ?? []).some(
					(l) => l.batch_id || (l.quantity !== null && l.quantity !== undefined)
				)
			) {
				throw new AppError('validation', 'this item has no batches', [
					{ path: 'lines', message: 'not a batched item' }
				]);
			}
			const qty = data.quantity;
			if (qty === null || qty === undefined) {
				throw new AppError('validation', 'quantity required', [
					{ path: 'quantity', message: 'required' }
				]);
			}
			if (qty > item.quantity + 1e-9)
				throw new AppError('insufficient_quantity', 'more than in stock');
			await s.db
				.updateTable('items')
				.set({ quantity: roundQty(subQty(item.quantity, qty)), updated_at: now })
				.where('id', '=', item.id)
				.execute();
			const u: Usage = { ...base, id: newId(), batch_id: null, quantity: qty };
			await s.db.insertInto('usage').values(u).execute();
			rows.push(u);
		}

		const total = rows.reduce((sum, r) => addQty(sum, r.quantity), 0);
		await recordHistory(s, access, 'item', item.id, 'use', null, {
			reason: data.reason,
			note: data.note ?? null,
			quantity: total,
			batches: rows
				.filter((r) => r.batch_id)
				.map((r) => ({ batch_id: r.batch_id, quantity: r.quantity }))
		});
		await afterStockChange(s, access, item.id);
		// an open auto row (below minimum, restock flag) already asks for this item: no duplicate
		const autoRow = await s.db
			.selectFrom('shopping_list')
			.select('id')
			.where('item_id', '=', item.id)
			.where('source', '=', 'auto')
			.where('status', '=', 'open')
			.where('deleted_at', 'is', null)
			.executeTakeFirst();
		if (data.add_to_shopping && !autoRow) {
			await addShopping(s, access, {
				text: item.name,
				quantity: total,
				item_id: item.id,
				reason: 'rotation'
			});
		}
		return rows;
	});
}

export interface UsageView extends Usage {
	user_name: string | null;
}

export async function listUsage(
	svc: Svc,
	access: Access,
	itemId: string,
	limit = 50
): Promise<UsageView[]> {
	assertRead(access);
	return svc.db
		.selectFrom('usage as u')
		.leftJoin('users as x', 'x.id', 'u.user_id')
		.selectAll('u')
		.select('x.name as user_name')
		.where('u.item_id', '=', itemId)
		.where('u.collection_id', '=', access.collectionId)
		.where('u.deleted_at', 'is', null)
		.orderBy('u.at', 'desc')
		.limit(limit)
		.execute();
}
