/** Batches: dated lots of a batched item (quantity, acquired date, expiries, price, vendor). */
import { z } from 'zod';
import type { Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { assertRead, assertWrite, nowIso, tx, type Access, type Svc } from './context.ts';
import { afterStockChange } from './hooks.ts';
import { recordHistory } from './history.ts';
import { getItem } from './items.ts';
import { roundQty } from './qty.ts';
import { reindexItem } from './search.ts';
import { decimal, optDate, optDecimal, optText, parse } from './validate.ts';

export type Batch = Row<'batches'>;
export interface BatchView extends Batch {
	effective_expiry: string | null;
}

/** Effective expiry = printed date if known, else the estimate (PLAN › Data model). */
export const effectiveExpiry = (
	b: Pick<Batch, 'printed_expiry' | 'estimated_expiry'>
): string | null => b.printed_expiry ?? b.estimated_expiry ?? null;

export const batchInput = z.object({
	quantity: decimal.refine((n) => n >= 0, 'must not be negative'),
	acquired_on: optDate,
	acquired_precision: z.enum(['day', 'month', 'year']).default('day'),
	printed_expiry: optDate,
	estimated_expiry: optDate,
	opened_on: optDate,
	price: optDecimal.refine((n) => n === null || n === undefined || n >= 0, 'must not be negative'),
	currency: optText(3).transform((c) => (c ? c.toUpperCase() : c)),
	vendor: optText(200),
	notes: optText(2000)
});

const view = (b: Batch): BatchView => ({ ...b, effective_expiry: effectiveExpiry(b) });

export async function listBatches(svc: Svc, access: Access, itemId: string): Promise<BatchView[]> {
	assertRead(access);
	const rows = await svc.db
		.selectFrom('batches')
		.selectAll()
		.where('item_id', '=', itemId)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.execute();
	// earliest effective expiry first, undated last (information only — never a preselection)
	return rows.map(view).sort((a, b) => {
		if (a.effective_expiry === b.effective_expiry) return a.created_at.localeCompare(b.created_at);
		if (!a.effective_expiry) return 1;
		if (!b.effective_expiry) return -1;
		return a.effective_expiry.localeCompare(b.effective_expiry);
	});
}

export async function getBatch(svc: Svc, access: Access, id: string): Promise<Batch> {
	assertRead(access);
	const row = await svc.db
		.selectFrom('batches')
		.selectAll()
		.where('id', '=', id)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.executeTakeFirst();
	if (!row) throw new AppError('not_found', 'batch not found');
	return row;
}

function fromInput(data: z.output<typeof batchInput>) {
	return {
		quantity: roundQty(data.quantity),
		acquired_on: data.acquired_on ?? null,
		acquired_precision: data.acquired_precision,
		printed_expiry: data.printed_expiry ?? null,
		estimated_expiry: data.estimated_expiry ?? null,
		opened_on: data.opened_on ?? null,
		price: data.price ?? null,
		currency: data.currency ?? null,
		vendor: data.vendor ?? null,
		notes: data.notes ?? null
	};
}

export async function addBatch(
	svc: Svc,
	access: Access,
	itemId: string,
	raw: unknown
): Promise<Batch> {
	assertWrite(access);
	const data = parse(batchInput, raw);
	return tx(svc, async (s) => {
		const item = await getItem(s, access, itemId);
		if (item.tracking !== 'batched') throw new AppError('conflict', 'item does not track batches');
		const now = nowIso(s);
		const row: Batch = {
			id: newId(),
			collection_id: access.collectionId,
			item_id: itemId,
			...fromInput(data),
			created_at: now,
			updated_at: now,
			deleted_at: null
		};
		await s.db.insertInto('batches').values(row).execute();
		await recordHistory(s, access, 'batch', row.id, 'create', null, row);
		await reindexItem(s, itemId);
		await afterStockChange(s, access, itemId);
		return row;
	});
}

export async function updateBatch(
	svc: Svc,
	access: Access,
	id: string,
	raw: unknown
): Promise<Batch> {
	assertWrite(access);
	const data = parse(batchInput, raw);
	return tx(svc, async (s) => {
		const before = await getBatch(s, access, id);
		const after: Batch = { ...before, ...fromInput(data), updated_at: nowIso(s) };
		await s.db.updateTable('batches').set(after).where('id', '=', id).execute();
		await recordHistory(s, access, 'batch', id, 'update', before, after);
		await reindexItem(s, before.item_id);
		await afterStockChange(s, access, before.item_id);
		return after;
	});
}

export async function deleteBatch(svc: Svc, access: Access, id: string): Promise<void> {
	assertWrite(access);
	await tx(svc, async (s) => {
		const before = await getBatch(s, access, id);
		const now = nowIso(s);
		await s.db
			.updateTable('batches')
			.set({ deleted_at: now, updated_at: now })
			.where('id', '=', id)
			.execute();
		await recordHistory(s, access, 'batch', id, 'delete', before, { ...before, deleted_at: now });
		await reindexItem(s, before.item_id);
		await afterStockChange(s, access, before.item_id);
	});
}
