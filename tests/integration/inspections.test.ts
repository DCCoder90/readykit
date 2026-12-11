import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	createItem,
	deleteItem,
	getItem,
	restoreItem,
	updateItem
} from '#lib/server/services/items.ts';
import { addBatch, deleteBatch, updateBatch } from '#lib/server/services/batches.ts';
import {
	createPoint,
	deletePoint,
	freshNextDue,
	generalPoint,
	getInspectionDetail,
	getPoint,
	inspectionCursor,
	inspectItem,
	listCollectionInspections,
	listInspections,
	listPoints,
	recordInspection,
	sweepDue,
	updatePoint
} from '#lib/server/services/inspections.ts';
import { listTrash, restoreFromTrash, purgeFromTrash } from '#lib/server/services/trash.ts';
import { listHistory } from '#lib/server/services/history.ts';
import { dashboard } from '#lib/server/services/dashboard.ts';
import { updateCollection } from '#lib/server/services/collections.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';
import type { Access } from '#lib/server/services/context.ts';

/** Every stored next_due equals a fresh computation (PLAN › Rules: "Tests assert stored = freshly computed"). */
async function assertConsistent(ctx: TestCtx) {
	const points = await ctx.svc.db
		.selectFrom('inspection_points')
		.select(['id', 'next_due'])
		.execute();
	for (const p of points)
		expect(p.next_due, `point ${p.id}`).toBe(await freshNextDue(ctx.svc, p.id));
	return points.length;
}

describe('inspection points and stored next_due', () => {
	let ctx: TestCtx;
	let access: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc)); // America/Chicago, today = 2026-06-15
	});
	afterAll(async () => ctx.destroy());

	it('a new point on a never-inspected item is due on the item created date', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Smoke alarm' });
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Test alarm',
			checklist: '- press test\n- hear beep',
			interval_value: '1',
			interval_unit: 'months'
		});
		expect(p.next_due).toBe('2026-06-15');
		expect(p.last_done_on).toBeNull();
		await assertConsistent(ctx);
	});

	it('inspect from the item page: a general check (created once) or one of its own checks', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Pry bar' });
		const first = await inspectItem(ctx.svc, access, item.id, 'general', { result: 'ok' });
		expect(first.point).toMatchObject({
			name: 'General check',
			interval_value: null,
			next_due: null,
			last_done_on: '2026-06-15'
		});
		const second = await inspectItem(ctx.svc, access, item.id, 'general', {
			result: 'attention',
			notes: 'a little rust'
		});
		expect(second.point.id).toBe(first.point.id);
		expect((await generalPoint(ctx.svc, access, item.id)).id).toBe(first.point.id);
		expect(await listPoints(ctx.svc, access, item.id)).toHaveLength(1);

		// a scheduled check done early counts as done
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Oil hinge',
			interval_value: '6',
			interval_unit: 'months'
		});
		const r = await inspectItem(ctx.svc, access, item.id, p.id, { result: 'ok' });
		expect(r.point.next_due).toBe('2026-12-15');

		// another item's check, a missing choice and a bad form are refused without side effects
		const other = await createItem(ctx.svc, access, { name: 'Other' });
		const op = await createPoint(ctx.svc, access, other.id, { name: 'x' });
		await expect(
			inspectItem(ctx.svc, access, item.id, op.id, { result: 'ok' })
		).rejects.toMatchObject({ code: 'validation' });
		await expect(inspectItem(ctx.svc, access, item.id, '', { result: 'ok' })).rejects.toMatchObject(
			{ code: 'validation' }
		);
		await expect(
			inspectItem(ctx.svc, access, other.id, 'general', { result: 'nope' })
		).rejects.toMatchObject({ code: 'validation' });
		expect(await listPoints(ctx.svc, access, other.id)).toHaveLength(1);
		await assertConsistent(ctx);
	});

	it('recording an inspection moves next_due, sets last_done_on and writes history', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Generator' });
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Run 15 min',
			interval_value: '3',
			interval_unit: 'months'
		});
		const r = await recordInspection(ctx.svc, access, p.id, { result: 'ok', notes: 'ran fine' });
		expect(r.inspection.performed_on).toBe('2026-06-15');
		expect(r.point.last_done_on).toBe('2026-06-15');
		expect(r.point.next_due).toBe('2026-09-15');
		expect((await listInspections(ctx.svc, access, p.id))[0]).toMatchObject({
			result: 'ok',
			notes: 'ran fine'
		});
		const h = await listHistory(ctx.svc, access, { entityId: item.id });
		expect(h.some((e) => e.action === 'inspect')).toBe(true);
		await assertConsistent(ctx);
	});

	it('a back-dated inspection never moves last_done_on backwards', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Fire extinguisher' });
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Gauge',
			interval_value: '1',
			interval_unit: 'months'
		});
		await recordInspection(ctx.svc, access, p.id, { result: 'ok', performed_on: '2026-06-10' });
		const r = await recordInspection(ctx.svc, access, p.id, {
			result: 'attention',
			performed_on: '2026-05-01'
		});
		expect(r.point.last_done_on).toBe('2026-06-10');
		expect(r.point.next_due).toBe('2026-07-10');
	});

	it('rejects inspections dated in the future', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Radio' });
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Batteries',
			interval_value: '6',
			interval_unit: 'months'
		});
		await expect(
			recordInspection(ctx.svc, access, p.id, { result: 'ok', performed_on: '2026-06-16' })
		).rejects.toMatchObject({ code: 'validation' });
	});

	it('recount updates the quantity of simple items; batched items only keep the counted value', async () => {
		const simple = await createItem(ctx.svc, access, { name: 'Candles', quantity: '10' });
		const p = await createPoint(ctx.svc, access, simple.id, {
			name: 'Count',
			interval_value: '1',
			interval_unit: 'years'
		});
		await recordInspection(ctx.svc, access, p.id, { result: 'ok', quantity_counted: '7.5' });
		expect((await getItem(ctx.svc, access, simple.id)).quantity).toBe(7.5);

		const batched = await createItem(ctx.svc, access, { name: 'Rice', tracking: 'batched' });
		await addBatch(ctx.svc, access, batched.id, { quantity: '4' });
		const p2 = await createPoint(ctx.svc, access, batched.id, {
			name: 'Count',
			interval_value: '1',
			interval_unit: 'years'
		});
		const r = await recordInspection(ctx.svc, access, p2.id, {
			result: 'attention',
			quantity_counted: '3'
		});
		expect(r.inspection.quantity_counted).toBe(3);
		const b = await ctx.svc.db
			.selectFrom('batches')
			.select('quantity')
			.where('item_id', '=', batched.id)
			.execute();
		expect(b.map((x) => x.quantity)).toEqual([4]);
	});

	it('an ok inspection clears "needs first test"; attention/failed do not', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Water filter', needs_first_test: '1' });
		const p = await createPoint(ctx.svc, access, item.id, { name: 'Flow test' });
		await recordInspection(ctx.svc, access, p.id, { result: 'failed' });
		expect((await getItem(ctx.svc, access, item.id)).needs_first_test).toBe(1);
		await recordInspection(ctx.svc, access, p.id, { result: 'ok' });
		expect((await getItem(ctx.svc, access, item.id)).needs_first_test).toBe(0);
	});

	it('cap_at_expiry follows batch adds, date edits, deletes and quantity zero', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Medkit meds', tracking: 'batched' });
		await recordInspection(
			ctx.svc,
			access,
			(
				await createPoint(ctx.svc, access, item.id, {
					name: 'Check',
					interval_value: '1',
					interval_unit: 'years',
					cap_at_expiry: '1'
				})
			).id,
			{ result: 'ok' }
		);
		const [p] = await listPoints(ctx.svc, access, item.id);
		expect(p.next_due).toBe('2027-06-15');

		const b1 = await addBatch(ctx.svc, access, item.id, {
			quantity: '2',
			printed_expiry: '2027-01-31'
		});
		expect((await getPoint(ctx.svc, access, p.id)).next_due).toBe('2027-01-31');
		const b2 = await addBatch(ctx.svc, access, item.id, {
			quantity: '1',
			estimated_expiry: '2026-12-01'
		});
		expect((await getPoint(ctx.svc, access, p.id)).next_due).toBe('2026-12-01');
		await updateBatch(ctx.svc, access, b2.id, {
			quantity: '1',
			printed_expiry: '2026-11-15',
			estimated_expiry: '2026-12-01'
		});
		expect((await getPoint(ctx.svc, access, p.id)).next_due).toBe('2026-11-15');
		await updateBatch(ctx.svc, access, b2.id, { quantity: '0', printed_expiry: '2026-11-15' });
		expect((await getPoint(ctx.svc, access, p.id)).next_due).toBe('2027-01-31');
		await deleteBatch(ctx.svc, access, b1.id);
		expect((await getPoint(ctx.svc, access, p.id)).next_due).toBe('2027-06-15');
		await restoreFromTrash(ctx.svc, access, 'batch', b1.id);
		expect((await getPoint(ctx.svc, access, p.id)).next_due).toBe('2027-01-31');
		await assertConsistent(ctx);
	});

	it('editing a point recomputes; switching tracking recomputes', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Lantern', quantity: '1' });
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Charge',
			interval_value: '1',
			interval_unit: 'months'
		});
		await recordInspection(ctx.svc, access, p.id, { result: 'ok', performed_on: '2026-06-01' });
		const u = await updatePoint(ctx.svc, access, p.id, {
			name: 'Charge',
			interval_value: '2',
			interval_unit: 'days'
		});
		expect(u.next_due).toBe('2026-06-03');
		await updatePoint(ctx.svc, access, p.id, {
			name: 'Charge',
			interval_value: '2',
			interval_unit: 'days',
			cap_at_expiry: '1'
		});
		await updateItem(ctx.svc, access, item.id, { name: 'Lantern', tracking: 'batched' });
		await assertConsistent(ctx);
	});

	it('points go to the trash and come back; they are hidden with their trashed item', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Weather radio' });
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Crank test',
			interval_value: '3',
			interval_unit: 'months'
		});
		await deletePoint(ctx.svc, access, p.id);
		expect(await listPoints(ctx.svc, access, item.id)).toHaveLength(0);
		expect(
			(await listTrash(ctx.svc, access)).some((e) => e.type === 'inspection_point' && e.id === p.id)
		).toBe(true);
		await restoreFromTrash(ctx.svc, access, 'inspection_point', p.id);
		expect(await listPoints(ctx.svc, access, item.id)).toHaveLength(1);

		await deleteItem(ctx.svc, access, item.id);
		await expect(recordInspection(ctx.svc, access, p.id, { result: 'ok' })).rejects.toMatchObject({
			code: 'not_found'
		});
		await restoreItem(ctx.svc, access, item.id);
		await deletePoint(ctx.svc, access, p.id);
		await purgeFromTrash(ctx.svc, access, 'inspection_point', p.id);
		expect(
			await ctx.svc.db
				.selectFrom('inspection_points')
				.select('id')
				.where('id', '=', p.id)
				.executeTakeFirst()
		).toBeUndefined();
	});

	it('the sweep repairs drifted values and reports what it changed', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Sump pump' });
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Pour test',
			interval_value: '3',
			interval_unit: 'months'
		});
		await ctx.svc.db
			.updateTable('inspection_points')
			.set({ next_due: '1999-01-01' })
			.where('id', '=', p.id)
			.execute();
		const r = await sweepDue(ctx.svc);
		expect(r.changed).toBeGreaterThanOrEqual(1);
		expect(r.checked).toBeGreaterThan(r.changed - 1);
		expect((await getPoint(ctx.svc, access, p.id)).next_due).toBe('2026-06-15');
		expect((await sweepDue(ctx.svc)).changed).toBe(0);
		expect(await assertConsistent(ctx)).toBeGreaterThan(5);
	});

	it('viewers cannot create points or record inspections', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Ladder' });
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Look',
			interval_value: '1',
			interval_unit: 'years'
		});
		const viewer = await memberAccess(ctx.svc, access.collectionId, 'viewer');
		await expect(createPoint(ctx.svc, viewer, item.id, { name: 'x' })).rejects.toMatchObject({
			code: 'forbidden'
		});
		await expect(recordInspection(ctx.svc, viewer, p.id, { result: 'ok' })).rejects.toMatchObject({
			code: 'forbidden'
		});
		const editor = await memberAccess(ctx.svc, access.collectionId, 'editor');
		await expect(recordInspection(ctx.svc, editor, p.id, { result: 'ok' })).resolves.toBeTruthy();
	});

	it('points of another collection are not found', async () => {
		const other = await ownerWithCollection(ctx.svc);
		const item = await createItem(ctx.svc, access, { name: 'Mine' });
		const p = await createPoint(ctx.svc, access, item.id, { name: 'Mine' });
		await expect(getPoint(ctx.svc, other.access, p.id)).rejects.toMatchObject({
			code: 'not_found'
		});
		await expect(
			recordInspection(ctx.svc, other.access, p.id, { result: 'ok' })
		).rejects.toMatchObject({ code: 'not_found' });
	});
});

describe('dashboard lists (evaluated against the collection today)', () => {
	let ctx: TestCtx;
	let access: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc, 'Pacific/Auckland'));
	});
	afterAll(async () => ctx.destroy());

	it('builds overdue / due soon / expiring / rotate soon / restock / needs first test', async () => {
		// 2026-06-15T12:00Z is 2026-06-16 00:00 in Auckland (NZST, UTC+12)
		const today = '2026-06-16';
		const overdueItem = await createItem(ctx.svc, access, { name: 'Overdue thing' });
		const op = await createPoint(ctx.svc, access, overdueItem.id, {
			name: 'Monthly',
			interval_value: '1',
			interval_unit: 'months'
		});
		await recordInspection(ctx.svc, access, op.id, { result: 'ok', performed_on: '2026-05-01' });
		const soonItem = await createItem(ctx.svc, access, { name: 'Soon thing' });
		const sp = await createPoint(ctx.svc, access, soonItem.id, {
			name: 'Weekly',
			interval_value: '7',
			interval_unit: 'days'
		});
		await recordInspection(ctx.svc, access, sp.id, { result: 'ok', performed_on: '2026-06-12' });
		const fine = await createItem(ctx.svc, access, { name: 'Fine thing' });
		const fp = await createPoint(ctx.svc, access, fine.id, {
			name: 'Yearly',
			interval_value: '1',
			interval_unit: 'years'
		});
		await recordInspection(ctx.svc, access, fp.id, { result: 'ok' });
		const retired = await createItem(ctx.svc, access, { name: 'Retired thing', status: 'retired' });
		await createPoint(ctx.svc, access, retired.id, {
			name: 'Never',
			interval_value: '1',
			interval_unit: 'days'
		});

		const food = await createItem(ctx.svc, access, {
			name: 'Canned beans',
			tracking: 'batched',
			rotate_window_days: '60',
			min_quantity: '20'
		});
		await addBatch(ctx.svc, access, food.id, { quantity: '3', printed_expiry: '2026-06-01' }); // expired
		await addBatch(ctx.svc, access, food.id, { quantity: '2', printed_expiry: '2026-06-25' }); // expiring + rotate soon
		await addBatch(ctx.svc, access, food.id, { quantity: '1', estimated_expiry: '2026-08-01' }); // rotate soon only
		await addBatch(ctx.svc, access, food.id, { quantity: '0', printed_expiry: '2026-06-20' }); // used up: ignored
		await addBatch(ctx.svc, access, food.id, { quantity: '4', printed_expiry: '2027-06-20' }); // fine
		const flagged = await createItem(ctx.svc, access, {
			name: 'Tarp',
			restock_flag: '1',
			restock_reason: 'torn'
		});
		const firstTest = await createItem(ctx.svc, access, {
			name: 'New stove',
			needs_first_test: '1'
		});

		const d = await dashboard(ctx.svc, access);
		expect(d.today).toBe(today);
		expect(d.overdue.map((r) => r.item_name)).toEqual(['Overdue thing']);
		expect(d.dueSoon.map((r) => r.item_name)).toContain('Soon thing');
		expect(d.dueSoon.map((r) => r.item_name)).not.toContain('Fine thing');
		expect([...d.overdue, ...d.dueSoon].map((r) => r.item_name)).not.toContain('Retired thing');
		// expiring: expired first, then by date; quantity-0 batches ignored
		expect(d.expiring.map((b) => [b.item_name, b.effective_expiry, b.expired])).toEqual([
			['Canned beans', '2026-06-01', true],
			['Canned beans', '2026-06-25', false]
		]);
		expect(d.rotateSoon.map((b) => b.effective_expiry)).toEqual(['2026-06-25', '2026-08-01']);
		expect(d.restock.map((i) => i.name).sort()).toEqual(['Canned beans', 'Tarp']);
		expect(d.restock.find((i) => i.name === 'Canned beans')?.reason).toBe('below_min');
		expect(d.needsFirstTest.map((i) => i.id)).toEqual([firstTest.id]);
		expect(flagged).toBeTruthy();
	});
});

describe('review fixes', () => {
	let ctx: TestCtx;
	beforeAll(async () => {
		ctx = await createTestCtx();
	});
	afterAll(async () => ctx.destroy());

	it('changing the collection time zone recomputes never-inspected due dates at once', async () => {
		// 2026-06-15T02:00Z is 06-15 in UTC but 06-14 in Chicago
		ctx.clock.now = new Date('2026-06-15T02:00:00Z');
		const { access } = await ownerWithCollection(ctx.svc, 'UTC');
		const item = await createItem(ctx.svc, access, { name: 'Alarm' });
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Test',
			interval_value: '1',
			interval_unit: 'months'
		});
		expect(p.next_due).toBe('2026-06-15');
		await updateCollection(ctx.svc, access, { timezone: 'America/Chicago' });
		expect(
			(await getPoint(ctx.svc, { ...access, timezone: 'America/Chicago' }, p.id)).next_due
		).toBe('2026-06-14');
		await assertConsistent(ctx);
	});

	it('a recount runs the stock hook (stored due dates stay consistent)', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const item = await createItem(ctx.svc, access, { name: 'Flares', quantity: '6' });
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Count',
			interval_value: '1',
			interval_unit: 'years'
		});
		const r = await recordInspection(ctx.svc, access, p.id, {
			result: 'ok',
			quantity_counted: '4'
		});
		expect((await getItem(ctx.svc, access, item.id)).quantity).toBe(4);
		const h = await listHistory(ctx.svc, access, { entityId: item.id });
		const inspect = h.find((e) => e.action === 'inspect');
		expect(inspect?.after).toMatchObject({
			point: 'Count',
			result: 'ok',
			quantity_counted: 4,
			next_due: r.point.next_due
		});
		await assertConsistent(ctx);
	});
});

describe('past inspections across the collection', () => {
	let ctx: TestCtx;
	let access: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc));
	});
	afterAll(async () => ctx.destroy());

	it('lists recorded inspections newest first with item, point and performer', async () => {
		const tank = await createItem(ctx.svc, access, { name: 'Water tank' });
		const radio = await createItem(ctx.svc, access, { name: 'Radio' });
		const leak = await createPoint(ctx.svc, access, tank.id, { name: 'Leak check' });
		const batt = await createPoint(ctx.svc, access, radio.id, { name: 'Battery' });
		const a = await recordInspection(ctx.svc, access, leak.id, {
			result: 'ok',
			performed_on: '2026-06-01'
		});
		const b = await recordInspection(ctx.svc, access, batt.id, {
			result: 'failed',
			performed_on: '2026-06-10',
			notes: 'corroded'
		});
		ctx.clock.now = new Date(ctx.clock.now.getTime() + 1000);
		const c = await recordInspection(ctx.svc, access, leak.id, {
			result: 'attention',
			performed_on: '2026-06-10'
		});
		const list = await listCollectionInspections(ctx.svc, access);
		expect(list.map((x) => x.id)).toEqual([c.inspection.id, b.inspection.id, a.inspection.id]);
		expect(list[1]).toMatchObject({
			item_name: 'Radio',
			point_name: 'Battery',
			result: 'failed',
			notes: 'corroded',
			performed_by_name: expect.any(String) as string
		});

		// paging: each page continues after the previous page's last row
		const first = await listCollectionInspections(ctx.svc, access, { limit: 2 });
		const rest = await listCollectionInspections(ctx.svc, access, {
			limit: 2,
			before: inspectionCursor(first[1])
		});
		expect([...first, ...rest].map((x) => x.id)).toEqual(list.map((x) => x.id));

		// viewers can read; other collections see nothing
		const viewer = await memberAccess(ctx.svc, access.collectionId, 'viewer');
		expect(await listCollectionInspections(ctx.svc, viewer)).toHaveLength(3);
		const other = await ownerWithCollection(ctx.svc);
		expect(await listCollectionInspections(ctx.svc, other.access)).toHaveLength(0);

		// a trashed item or point takes its inspections out of the list
		await deleteItem(ctx.svc, access, radio.id);
		await deletePoint(ctx.svc, access, leak.id);
		expect(await listCollectionInspections(ctx.svc, access)).toHaveLength(0);
	});

	it('one inspection in full, even when its item is in the trash', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Pump', unit: 'pcs' });
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Prime',
			interval_value: '1',
			interval_unit: 'months'
		});
		const r = await recordInspection(ctx.svc, access, p.id, {
			result: 'attention',
			notes: 'gauge 40 psi\norder a seal',
			quantity_counted: '2'
		});
		const d = await getInspectionDetail(ctx.svc, access, r.inspection.id);
		expect(d.inspection).toMatchObject({
			id: r.inspection.id,
			notes: 'gauge 40 psi\norder a seal',
			quantity_counted: 2,
			performed_by_name: expect.any(String) as string
		});
		expect(d.item).toEqual({ id: item.id, name: 'Pump', unit: 'pcs', deleted: false });
		expect(d.point).toEqual({
			id: p.id,
			name: 'Prime',
			next_due: r.point.next_due,
			deleted: false
		});

		await deleteItem(ctx.svc, access, item.id);
		const gone = await getInspectionDetail(ctx.svc, access, r.inspection.id);
		expect(gone.item.deleted).toBe(true);
		expect(gone.point.deleted).toBe(true);

		const viewer = await memberAccess(ctx.svc, access.collectionId, 'viewer');
		await expect(getInspectionDetail(ctx.svc, viewer, r.inspection.id)).resolves.toBeTruthy();
		const other = await ownerWithCollection(ctx.svc);
		await expect(getInspectionDetail(ctx.svc, other.access, r.inspection.id)).rejects.toMatchObject(
			{ code: 'not_found' }
		);
		await expect(getInspectionDetail(ctx.svc, access, 'nope')).rejects.toMatchObject({
			code: 'not_found'
		});
	});

	it('an inspection with nothing extra recorded', async () => {
		const item = await createItem(ctx.svc, access, { name: 'Ladder' });
		const p = await createPoint(ctx.svc, access, item.id, { name: 'Look' });
		const r = await recordInspection(ctx.svc, access, p.id, { result: 'ok' });
		const d = await getInspectionDetail(ctx.svc, access, r.inspection.id);
		expect(d.inspection).toMatchObject({ notes: null, quantity_counted: null });
		expect(d.point.next_due).toBeNull();
	});

	it("the item's History entry names the inspection it records", async () => {
		const item = await createItem(ctx.svc, access, { name: 'Lamp' });
		const p = await createPoint(ctx.svc, access, item.id, { name: 'Bulb' });
		const r = await recordInspection(ctx.svc, access, p.id, { result: 'ok' });
		const h = await listHistory(ctx.svc, access, { entityId: item.id });
		expect(h.find((e) => e.action === 'inspect')?.after).toMatchObject({
			inspection_id: r.inspection.id
		});
	});
});
