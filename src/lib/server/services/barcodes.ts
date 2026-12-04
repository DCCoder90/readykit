/**
 * Barcodes on items (PLAN › Barcodes): one item can have several; a scan finds the live items in
 * the collection carrying the code. A code belongs to at most one item per collection, trashed
 * items included (D-78). Removing a barcode deletes it (it is not an inventory record; the change
 * history keeps it).
 */
import { z } from 'zod';
import type { Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { assertRead, assertWrite, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { getItem } from './items.ts';
import { reindexItem } from './search.ts';
import { optText, parse } from './validate.ts';

export type Barcode = Row<'item_barcodes'>;

/** Codes are printable text without spaces (EAN/UPC digits, Code 128, QR text). */
export const barcodeCode = z
	.string()
	.transform((s) => s.trim())
	.pipe(
		z
			.string()
			.min(1)
			.max(200)
			.regex(/^[\x21-\x7e]+$/, 'letters, digits and symbols only, no spaces')
	);

const barcodeInput = z.object({ code: barcodeCode, symbology: optText(40) });

export async function listBarcodes(svc: Svc, access: Access, itemId: string): Promise<Barcode[]> {
	assertRead(access);
	return svc.db
		.selectFrom('item_barcodes')
		.selectAll()
		.where('item_id', '=', itemId)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.orderBy('created_at')
		.orderBy('id')
		.execute();
}

/** Live items in the collection with this code (usually one). */
export async function findByCode(
	svc: Svc,
	access: Access,
	code: string
): Promise<{ id: string; name: string }[]> {
	assertRead(access);
	return svc.db
		.selectFrom('item_barcodes as b')
		.innerJoin('items as i', 'i.id', 'b.item_id')
		.select(['i.id', 'i.name'])
		.where('b.collection_id', '=', access.collectionId)
		.where('b.code', '=', code.trim())
		.where('b.deleted_at', 'is', null)
		.where('i.deleted_at', 'is', null)
		.orderBy('i.name')
		.distinct()
		.execute();
}

export async function addBarcode(
	svc: Svc,
	access: Access,
	itemId: string,
	raw: unknown
): Promise<Barcode> {
	assertWrite(access);
	const data = parse(barcodeInput, raw);
	return tx(svc, async (s) => {
		await getItem(s, access, itemId);
		// trashed items count too: restoring one must not leave a code on two live items
		const taken = await s.db
			.selectFrom('item_barcodes as b')
			.innerJoin('items as i', 'i.id', 'b.item_id')
			.select(['i.id', 'i.name', 'i.deleted_at'])
			.where('b.collection_id', '=', access.collectionId)
			.where('b.code', '=', data.code)
			.where('b.deleted_at', 'is', null)
			.execute();
		if (taken.some((i) => i.id === itemId)) throw new AppError('conflict', 'already on this item');
		if (taken.length)
			throw new AppError(
				'conflict',
				`already on ${taken.map((i) => (i.deleted_at ? `${i.name} (in the trash)` : i.name)).join(', ')}`
			);
		const now = nowIso(s);
		const row: Barcode = {
			id: newId(),
			collection_id: access.collectionId,
			item_id: itemId,
			code: data.code,
			symbology: data.symbology ?? null,
			created_at: now,
			updated_at: now,
			deleted_at: null
		};
		await s.db.insertInto('item_barcodes').values(row).execute();
		await recordHistory(s, access, 'barcode', row.id, 'create', null, row);
		// the code is part of the item's search text
		await reindexItem(s, row.item_id);
		return row;
	});
}

export async function removeBarcode(svc: Svc, access: Access, id: string): Promise<void> {
	assertWrite(access);
	await tx(svc, async (s) => {
		const before = await s.db
			.selectFrom('item_barcodes')
			.selectAll()
			.where('id', '=', id)
			.where('collection_id', '=', access.collectionId)
			.where('deleted_at', 'is', null)
			.executeTakeFirst();
		if (!before) throw new AppError('not_found', 'barcode not found');
		await s.db.deleteFrom('item_barcodes').where('id', '=', id).execute();
		await recordHistory(s, access, 'barcode', id, 'delete', before, null);
		await reindexItem(s, before.item_id);
	});
}
