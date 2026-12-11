/** Inspection points (each with its own schedule) and recorded inspections. */
import { z } from 'zod';
import type { Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { assertRead, assertWrite, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { computeNextDue } from './due.ts';
import { effectiveExpiry } from './batches.ts';
import { dateOfTimestamp, minDate, todayIn } from './time.ts';
import { boolish, optDate, optDecimal, optInt, optText, parse, reqText } from './validate.ts';

export type Point = Row<'inspection_points'>;
export type Inspection = Row<'inspections'>;

export const pointInput = z
	.object({
		name: reqText(200),
		checklist: optText(5000),
		interval_value: optInt.refine(
			(v) => v === null || v === undefined || v >= 1,
			'must be at least 1'
		),
		interval_unit: z.preprocess(
			(v) => (v === '' ? null : v),
			z.enum(['days', 'months', 'years']).nullish()
		),
		cap_at_expiry: boolish.default(false)
	})
	.superRefine((v, ctx) => {
		const hasValue = v.interval_value !== null && v.interval_value !== undefined;
		if (hasValue !== !!v.interval_unit) {
			ctx.addIssue({
				code: 'custom',
				path: ['interval_unit'],
				message: 'set both the interval and its unit, or neither'
			});
		}
	});

export const inspectionInput = z.object({
	result: z.enum(['ok', 'attention', 'failed']),
	performed_on: optDate,
	notes: optText(5000),
	quantity_counted: optDecimal.refine(
		(v) => v === null || v === undefined || v >= 0,
		'must not be negative'
	)
});

async function liveItem(svc: Svc, access: Access, itemId: string) {
	const item = await svc.db
		.selectFrom('items')
		.selectAll()
		.where('id', '=', itemId)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.executeTakeFirst();
	if (!item) throw new AppError('not_found', 'item not found');
	return item;
}

/** A live point of a live item in the collection. */
export async function getPoint(svc: Svc, access: Access, id: string): Promise<Point> {
	assertRead(access);
	const p = await svc.db
		.selectFrom('inspection_points as p')
		.innerJoin('items as i', 'i.id', 'p.item_id')
		.selectAll('p')
		.where('p.id', '=', id)
		.where('p.collection_id', '=', access.collectionId)
		.where('p.deleted_at', 'is', null)
		.where('i.deleted_at', 'is', null)
		.executeTakeFirst();
	if (!p) throw new AppError('not_found', 'inspection point not found');
	return p;
}

export async function listPoints(svc: Svc, access: Access, itemId: string): Promise<Point[]> {
	assertRead(access);
	const rows = await svc.db
		.selectFrom('inspection_points')
		.selectAll()
		.where('item_id', '=', itemId)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.orderBy('name')
		.execute();
	// soonest first, points with nothing due last
	return rows.sort((a, b) => (a.next_due ?? '9999').localeCompare(b.next_due ?? '9999'));
}

/** Earliest effective expiry over the item's live batches that still hold something. */
export async function earliestExpiry(svc: Svc, itemId: string): Promise<string | null> {
	const batches = await svc.db
		.selectFrom('batches')
		.select(['printed_expiry', 'estimated_expiry'])
		.where('item_id', '=', itemId)
		.where('deleted_at', 'is', null)
		.where('quantity', '>', 0)
		.execute();
	return minDate(...batches.map(effectiveExpiry));
}

/** next_due computed from scratch (used by recomputeDue, the sweep and the consistency tests). */
export async function freshNextDue(svc: Svc, pointId: string): Promise<string | null> {
	const row = await svc.db
		.selectFrom('inspection_points as p')
		.innerJoin('items as i', 'i.id', 'p.item_id')
		.innerJoin('collections as c', 'c.id', 'p.collection_id')
		.select([
			'p.interval_value',
			'p.interval_unit',
			'p.last_done_on',
			'p.cap_at_expiry',
			'p.item_id',
			'i.created_at as item_created_at',
			'c.timezone'
		])
		.where('p.id', '=', pointId)
		.executeTakeFirstOrThrow();
	return computeNextDue(row, {
		createdOn: dateOfTimestamp(row.item_created_at, row.timezone),
		earliestExpiry: row.cap_at_expiry ? await earliestExpiry(svc, row.item_id) : null
	});
}

/** The one function that maintains the stored next_due. Returns true if it changed. */
export async function recomputeDue(svc: Svc, pointId: string): Promise<boolean> {
	const current = await svc.db
		.selectFrom('inspection_points')
		.select('next_due')
		.where('id', '=', pointId)
		.executeTakeFirstOrThrow();
	const next = await freshNextDue(svc, pointId);
	if (next === current.next_due) return false;
	await svc.db
		.updateTable('inspection_points')
		.set({ next_due: next })
		.where('id', '=', pointId)
		.execute();
	return true;
}

export async function recomputeDueForItem(svc: Svc, itemId: string): Promise<void> {
	const points = await svc.db
		.selectFrom('inspection_points')
		.select('id')
		.where('item_id', '=', itemId)
		.execute();
	for (const p of points) await recomputeDue(svc, p.id);
}

/** Recompute every point of a collection (e.g. after its time zone changed). */
export async function recomputeDueForCollection(svc: Svc, collectionId: string): Promise<void> {
	const points = await svc.db
		.selectFrom('inspection_points')
		.select('id')
		.where('collection_id', '=', collectionId)
		.execute();
	for (const p of points) await recomputeDue(svc, p.id);
}

/** Nightly safety net: recompute every point (trashed ones too, so a restore is already right). */
export async function sweepDue(svc: Svc): Promise<{ checked: number; changed: number }> {
	const points = await svc.db.selectFrom('inspection_points').select('id').execute();
	let changed = 0;
	for (const p of points) if (await tx(svc, (s) => recomputeDue(s, p.id))) changed++;
	return { checked: points.length, changed };
}

export async function createPoint(
	svc: Svc,
	access: Access,
	itemId: string,
	raw: unknown
): Promise<Point> {
	assertWrite(access);
	const data = parse(pointInput, raw);
	return tx(svc, async (s) => {
		await liveItem(s, access, itemId);
		const now = nowIso(s);
		const row: Point = {
			id: newId(),
			collection_id: access.collectionId,
			item_id: itemId,
			name: data.name,
			checklist: data.checklist ?? null,
			interval_value: data.interval_value ?? null,
			interval_unit: data.interval_unit ?? null,
			cap_at_expiry: data.cap_at_expiry ? 1 : 0,
			next_due: null,
			last_done_on: null,
			created_at: now,
			updated_at: now,
			deleted_at: null
		};
		await s.db.insertInto('inspection_points').values(row).execute();
		await recomputeDue(s, row.id);
		const after = await getPoint(s, access, row.id);
		await recordHistory(s, access, 'inspection_point', row.id, 'create', null, after);
		return after;
	});
}

export async function updatePoint(
	svc: Svc,
	access: Access,
	id: string,
	raw: unknown
): Promise<Point> {
	assertWrite(access);
	const data = parse(pointInput, raw);
	return tx(svc, async (s) => {
		const before = await getPoint(s, access, id);
		await s.db
			.updateTable('inspection_points')
			.set({
				name: data.name,
				checklist: data.checklist ?? null,
				interval_value: data.interval_value ?? null,
				interval_unit: data.interval_unit ?? null,
				cap_at_expiry: data.cap_at_expiry ? 1 : 0,
				updated_at: nowIso(s)
			})
			.where('id', '=', id)
			.execute();
		await recomputeDue(s, id);
		const after = await getPoint(s, access, id);
		await recordHistory(s, access, 'inspection_point', id, 'update', before, after);
		return after;
	});
}

export async function deletePoint(svc: Svc, access: Access, id: string): Promise<void> {
	assertWrite(access);
	await tx(svc, async (s) => {
		const before = await getPoint(s, access, id);
		const now = nowIso(s);
		await s.db
			.updateTable('inspection_points')
			.set({ deleted_at: now, updated_at: now })
			.where('id', '=', id)
			.execute();
		await recordHistory(s, access, 'inspection_point', id, 'delete', before, {
			...before,
			deleted_at: now
		});
	});
}

export async function recordInspection(
	svc: Svc,
	access: Access,
	pointId: string,
	raw: unknown
): Promise<{ inspection: Inspection; point: Point }> {
	assertWrite(access);
	const data = parse(inspectionInput, raw);
	const today = todayIn(access.timezone, svc.now());
	const performedOn = data.performed_on ?? today;
	if (performedOn > today) {
		throw new AppError('validation', 'inspection date is in the future', [
			{ path: 'performed_on', message: 'must not be in the future' }
		]);
	}
	return tx(svc, async (s) => {
		const point = await getPoint(s, access, pointId);
		const item = await liveItem(s, access, point.item_id);
		const now = nowIso(s);
		const inspection: Inspection = {
			id: newId(),
			collection_id: access.collectionId,
			point_id: point.id,
			item_id: item.id,
			performed_on: performedOn,
			performed_by: access.userId,
			result: data.result,
			notes: data.notes ?? null,
			quantity_counted: data.quantity_counted ?? null,
			created_at: now,
			updated_at: now,
			deleted_at: null
		};
		await s.db.insertInto('inspections').values(inspection).execute();
		const lastDone =
			point.last_done_on && point.last_done_on > performedOn ? point.last_done_on : performedOn;
		await s.db
			.updateTable('inspection_points')
			.set({ last_done_on: lastDone, updated_at: now })
			.where('id', '=', point.id)
			.execute();

		// recount: simple items take the counted quantity; batched items keep it on the inspection only
		const itemPatch: { quantity?: number; needs_first_test?: number } = {};
		if (
			inspection.quantity_counted !== null &&
			item.tracking === 'simple' &&
			inspection.quantity_counted !== item.quantity
		) {
			itemPatch.quantity = inspection.quantity_counted;
		}
		if (data.result === 'ok' && item.needs_first_test) itemPatch.needs_first_test = 0;
		if (Object.keys(itemPatch).length) {
			await s.db
				.updateTable('items')
				.set({ ...itemPatch, updated_at: now })
				.where('id', '=', item.id)
				.execute();
			await recordHistory(s, access, 'item', item.id, 'update', item, {
				...item,
				...itemPatch,
				updated_at: now
			});
			if (itemPatch.quantity !== undefined) {
				// late import: hooks.ts imports this module
				const { afterStockChange } = await import('./hooks.ts');
				await afterStockChange(s, access, item.id);
			}
		}
		await recomputeDue(s, point.id);
		const after = await getPoint(s, access, point.id);
		await recordHistory(s, access, 'item', item.id, 'inspect', null, {
			inspection_id: inspection.id,
			point: point.name,
			result: inspection.result,
			performed_on: inspection.performed_on,
			notes: inspection.notes,
			quantity_counted: inspection.quantity_counted,
			next_due: after.next_due
		});
		return { inspection, point: after };
	});
}

export interface InspectionView extends Inspection {
	performed_by_name: string | null;
}

export async function listInspections(
	svc: Svc,
	access: Access,
	pointId: string,
	limit = 50
): Promise<InspectionView[]> {
	assertRead(access);
	return svc.db
		.selectFrom('inspections as x')
		.leftJoin('users as u', 'u.id', 'x.performed_by')
		.selectAll('x')
		.select('u.name as performed_by_name')
		.where('x.point_id', '=', pointId)
		.where('x.collection_id', '=', access.collectionId)
		.where('x.deleted_at', 'is', null)
		.orderBy('x.performed_on', 'desc')
		.orderBy('x.created_at', 'desc')
		.limit(limit)
		.execute();
}

export async function getInspection(svc: Svc, access: Access, id: string): Promise<Inspection> {
	assertRead(access);
	const x = await svc.db
		.selectFrom('inspections')
		.selectAll()
		.where('id', '=', id)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.executeTakeFirst();
	if (!x) throw new AppError('not_found', 'inspection not found');
	return x;
}

/** One row of the collection-wide list of recorded inspections. */
export interface PastInspection extends InspectionView {
	item_name: string;
	point_name: string;
}

/** Opaque paging cursor for {@link listCollectionInspections}: the last row's sort key. */
export function inspectionCursor(x: Pick<Inspection, 'performed_on' | 'created_at' | 'id'>) {
	return `${x.performed_on}|${x.created_at}|${x.id}`;
}

/**
 * Recorded inspections across the collection, newest first (by date performed, then by when they
 * were recorded). Inspections of a trashed item or point are left out, as everywhere else.
 * `before` is a cursor from {@link inspectionCursor}.
 */
export async function listCollectionInspections(
	svc: Svc,
	access: Access,
	opts: { before?: string; limit?: number } = {}
): Promise<PastInspection[]> {
	assertRead(access);
	let q = svc.db
		.selectFrom('inspections as x')
		.innerJoin('items as i', 'i.id', 'x.item_id')
		.innerJoin('inspection_points as p', 'p.id', 'x.point_id')
		.leftJoin('users as u', 'u.id', 'x.performed_by')
		.selectAll('x')
		.select(['u.name as performed_by_name', 'i.name as item_name', 'p.name as point_name'])
		.where('x.collection_id', '=', access.collectionId)
		.where('x.deleted_at', 'is', null)
		.where('i.deleted_at', 'is', null)
		.where('p.deleted_at', 'is', null);
	const parts = opts.before?.split('|');
	if (parts?.length === 3) {
		const [on, at, id] = parts;
		q = q.where((eb) =>
			eb.or([
				eb('x.performed_on', '<', on),
				eb.and([eb('x.performed_on', '=', on), eb('x.created_at', '<', at)]),
				eb.and([eb('x.performed_on', '=', on), eb('x.created_at', '=', at), eb('x.id', '<', id)])
			])
		);
	}
	return q
		.orderBy('x.performed_on', 'desc')
		.orderBy('x.created_at', 'desc')
		.orderBy('x.id', 'desc')
		.limit(opts.limit ?? 100)
		.execute();
}

/** Everything the inspection page shows about one recorded inspection. */
export interface InspectionDetail {
	inspection: InspectionView;
	item: { id: string; name: string; unit: string; deleted: boolean };
	point: { id: string; name: string; next_due: string | null; deleted: boolean };
}

/**
 * One recorded inspection with its item, point and performer. Unlike {@link getPoint} this still
 * answers when the item or point is in the trash (flagged `deleted`), so a link to a past
 * inspection keeps working until the trash is emptied.
 */
export async function getInspectionDetail(
	svc: Svc,
	access: Access,
	id: string
): Promise<InspectionDetail> {
	assertRead(access);
	const r = await svc.db
		.selectFrom('inspections as x')
		.innerJoin('items as i', 'i.id', 'x.item_id')
		.innerJoin('inspection_points as p', 'p.id', 'x.point_id')
		.leftJoin('users as u', 'u.id', 'x.performed_by')
		.selectAll('x')
		.select([
			'u.name as performed_by_name',
			'i.name as item_name',
			'i.unit as item_unit',
			'i.deleted_at as item_deleted_at',
			'p.name as point_name',
			'p.next_due as point_next_due',
			'p.deleted_at as point_deleted_at'
		])
		.where('x.id', '=', id)
		.where('x.collection_id', '=', access.collectionId)
		.where('x.deleted_at', 'is', null)
		.executeTakeFirst();
	if (!r) throw new AppError('not_found', 'inspection not found');
	const {
		item_name,
		item_unit,
		item_deleted_at,
		point_name,
		point_next_due,
		point_deleted_at,
		...inspection
	} = r;
	return {
		inspection,
		item: { id: r.item_id, name: item_name, unit: item_unit, deleted: item_deleted_at !== null },
		point: {
			id: r.point_id,
			name: point_name,
			next_due: point_next_due,
			deleted: point_deleted_at !== null || item_deleted_at !== null
		}
	};
}

/** Name of the unscheduled point that on-demand "General check" inspections go to (D-106). */
export const GENERAL_POINT_NAME = 'General check';

export function isGeneralPoint(p: Pick<Point, 'name' | 'interval_value'>): boolean {
	return (
		p.interval_value === null && p.name.trim().toLowerCase() === GENERAL_POINT_NAME.toLowerCase()
	);
}

/**
 * The item's unscheduled "General check" point, created on first use. Found again by name
 * (ignoring case) among the item's live points without an interval; a renamed one is not reused.
 */
export async function generalPoint(svc: Svc, access: Access, itemId: string): Promise<Point> {
	assertWrite(access);
	return tx(svc, async (s) => {
		await liveItem(s, access, itemId);
		const existing = (await listPoints(s, access, itemId)).find(isGeneralPoint);
		return existing ?? createPoint(s, access, itemId, { name: GENERAL_POINT_NAME });
	});
}

/**
 * An inspection started from the item page (D-106): `point` is one of the item's point ids, or
 * `general` for an unscheduled check. Doing a scheduled point early counts as doing it.
 */
export async function inspectItem(
	svc: Svc,
	access: Access,
	itemId: string,
	point: string,
	raw: unknown
): Promise<{ inspection: Inspection; point: Point }> {
	assertWrite(access);
	parse(inspectionInput, raw); // report form errors before anything is created
	return tx(svc, async (s) => {
		let pointId: string;
		if (point === 'general') pointId = (await generalPoint(s, access, itemId)).id;
		else {
			const p = point ? await getPoint(s, access, point).catch(() => null) : null;
			if (!p || p.item_id !== itemId)
				throw new AppError('validation', 'choose a check', [
					{ path: 'point', message: 'choose a check' }
				]);
			pointId = p.id;
		}
		return recordInspection(s, access, pointId, raw);
	});
}
