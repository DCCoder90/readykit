/** Items list: explicit sort orders, attention filters (dashboard rules), due/expiry columns. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	createItem,
	itemDueExpiry,
	listItems,
	updateItem,
	type ItemFilters,
	type Item
} from '#lib/server/services/items.ts';
import { addBatch } from '#lib/server/services/batches.ts';
import { createLocation } from '#lib/server/services/locations.ts';
import { createPoint } from '#lib/server/services/inspections.ts';
import { dashboard } from '#lib/server/services/dashboard.ts';
import { loadItemTable } from '#lib/server/item-table.ts';
import { parseItemQuery } from '#lib/server/item-filters.ts';
import type { Access } from '#lib/server/services/context.ts';
import { createTestCtx, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

describe('items list: sort and attention', () => {
	let ctx: TestCtx;
	let access: Access;
	const it_ = {} as Record<'alpha' | 'bravo' | 'charlie' | 'delta' | 'echo', Item>;
	const names = async (f: ItemFilters) => (await listItems(ctx.svc, access, f)).map((r) => r.name);

	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc, 'America/Chicago'));
		const basement = await createLocation(ctx.svc, access, { name: 'Basement' });
		const garage = await createLocation(ctx.svc, access, { name: 'Garage' });
		const shelf = await createLocation(ctx.svc, access, {
			name: 'Shelf',
			parent_id: garage.id
		});

		// Alpha: created two weeks ago with a never-done point (overdue), below its minimum
		ctx.clock.now = new Date('2026-06-01T15:00:00.000Z');
		it_.alpha = await createItem(ctx.svc, access, {
			name: 'Alpha rope',
			quantity: '5',
			min_quantity: '10',
			location_id: basement.id
		});
		await createPoint(ctx.svc, access, it_.alpha.id, { name: 'Check fraying' });

		ctx.clock.now = new Date('2026-06-15T12:00:00.000Z');
		// Bravo: an expired batch
		it_.bravo = await createItem(ctx.svc, access, { name: 'Bravo beans', tracking: 'batched' });
		await addBatch(ctx.svc, access, it_.bravo.id, { quantity: '2', printed_expiry: '2026-06-10' });
		// Charlie: expiring within the window, and a point due today
		ctx.clock.now = new Date('2026-06-15T12:01:00.000Z');
		it_.charlie = await createItem(ctx.svc, access, { name: 'Charlie rice', tracking: 'batched' });
		await addBatch(ctx.svc, access, it_.charlie.id, {
			quantity: '8',
			estimated_expiry: '2026-06-20'
		});
		await addBatch(ctx.svc, access, it_.charlie.id, {
			quantity: '1',
			printed_expiry: '2027-01-01'
		});
		await createPoint(ctx.svc, access, it_.charlie.id, { name: 'Look for bugs' });
		// Delta: nothing needs attention
		ctx.clock.now = new Date('2026-06-15T12:02:00.000Z');
		it_.delta = await createItem(ctx.svc, access, {
			name: 'Delta lamp',
			quantity: '1',
			location_id: shelf.id
		});
		// Echo: retired, flagged for restock and overdue, so on no attention list
		ctx.clock.now = new Date('2026-06-01T15:00:00.000Z');
		it_.echo = await createItem(ctx.svc, access, {
			name: 'Echo radio',
			quantity: '0',
			min_quantity: '1'
		});
		await createPoint(ctx.svc, access, it_.echo.id, { name: 'Batteries' });
		ctx.clock.now = new Date('2026-06-15T12:03:00.000Z');
		await updateItem(ctx.svc, access, it_.echo.id, {
			name: 'Echo radio',
			quantity: '0',
			min_quantity: '1',
			status: 'retired'
		});
	});
	afterAll(async () => ctx.destroy());

	it('attention filters follow the dashboard rules', async () => {
		const d = await dashboard(ctx.svc, access);
		expect(await names({ attention: 'overdue' })).toEqual(['Alpha rope']);
		expect(d.overdue.map((r) => r.item_name)).toEqual(['Alpha rope']);
		expect(await names({ attention: 'due_soon' })).toEqual(['Charlie rice']);
		expect(await names({ attention: 'expiring' })).toEqual(['Bravo beans', 'Charlie rice']);
		expect(await names({ attention: 'expired' })).toEqual(['Bravo beans']);
		expect(await names({ attention: 'restock' })).toEqual(['Alpha rope']);
		expect(d.restock.map((r) => r.name)).toEqual(['Alpha rope']);
		// combined with other filters and with search
		expect(await names({ attention: 'expiring', q: 'charlie' })).toEqual(['Charlie rice']);
		expect(await names({ attention: 'expired', q: 'charlie' })).toEqual([]);
		expect(await names({ attention: 'overdue', status: 'active', kitsOnly: true })).toEqual([]);
	});

	it('sorts by name, quantity, due date and expiry', async () => {
		const live = { status: 'active' as const };
		expect(await names({ ...live, sort: { key: 'name', dir: 'asc' } })).toEqual([
			'Alpha rope',
			'Bravo beans',
			'Charlie rice',
			'Delta lamp'
		]);
		expect(await names({ ...live, sort: { key: 'name', dir: 'desc' } })).toEqual([
			'Delta lamp',
			'Charlie rice',
			'Bravo beans',
			'Alpha rope'
		]);
		expect(await names({ ...live, sort: { key: 'quantity', dir: 'asc' } })).toEqual([
			'Delta lamp',
			'Bravo beans',
			'Alpha rope',
			'Charlie rice'
		]);
		expect(await names({ ...live, sort: { key: 'quantity', dir: 'desc' } })).toEqual([
			'Charlie rice',
			'Alpha rope',
			'Bravo beans',
			'Delta lamp'
		]);
		// items without a date go last in both directions
		expect(await names({ ...live, sort: { key: 'due', dir: 'asc' } })).toEqual([
			'Alpha rope',
			'Charlie rice',
			'Bravo beans',
			'Delta lamp'
		]);
		expect(await names({ ...live, sort: { key: 'due', dir: 'desc' } })).toEqual([
			'Charlie rice',
			'Alpha rope',
			'Bravo beans',
			'Delta lamp'
		]);
		expect(await names({ ...live, sort: { key: 'expiry', dir: 'asc' } })).toEqual([
			'Bravo beans',
			'Charlie rice',
			'Alpha rope',
			'Delta lamp'
		]);
	});

	it('sorts by location and last change in SQL, empty last', async () => {
		const live = { status: 'active' as const };
		expect(await names({ ...live, sort: { key: 'location', dir: 'asc' } })).toEqual([
			'Alpha rope',
			'Delta lamp',
			'Bravo beans',
			'Charlie rice'
		]);
		expect(await names({ ...live, sort: { key: 'location', dir: 'desc' } })).toEqual([
			'Delta lamp',
			'Alpha rope',
			'Bravo beans',
			'Charlie rice'
		]);
		const rows = await listItems(ctx.svc, access, { sort: { key: 'updated', dir: 'desc' } });
		const stamps = rows.map((r) => r.updated_at);
		expect(stamps).toEqual([...stamps].sort().reverse());
		expect(rows[0].name).toBe('Echo radio');
		// the limit keeps the rows the SQL order puts first
		expect(await names({ ...live, limit: 2, sort: { key: 'name', dir: 'desc' } })).toEqual([
			'Delta lamp',
			'Charlie rice'
		]);
	});

	it('a search without an explicit sort keeps relevance order', async () => {
		const plain = await names({ q: 'rope' });
		expect(plain).toEqual(['Alpha rope']);
		expect(await names({ q: 'r', sort: { key: 'name', dir: 'desc' } })).toEqual(
			[...(await names({ q: 'r' }))].sort().reverse()
		);
	});

	it('next due and earliest expiry per item; the table adds the location path', async () => {
		const de = await itemDueExpiry(ctx.svc, access, [
			it_.alpha.id,
			it_.bravo.id,
			it_.charlie.id,
			it_.delta.id
		]);
		expect(de.get(it_.alpha.id)).toEqual({ next_due: '2026-06-01', earliest_expiry: null });
		expect(de.get(it_.bravo.id)).toEqual({ next_due: null, earliest_expiry: '2026-06-10' });
		expect(de.get(it_.charlie.id)).toEqual({
			next_due: '2026-06-15',
			earliest_expiry: '2026-06-20'
		});
		expect(de.has(it_.delta.id)).toBe(false);
		expect((await itemDueExpiry(ctx.svc, access, [])).size).toBe(0);

		const { rows, capped } = await loadItemTable(
			ctx.svc,
			access,
			parseItemQuery('status=active&sort=location'),
			3
		);
		expect(capped).toBe(true);
		expect(rows.map((r) => [r.name, r.location_path])).toEqual([
			['Alpha rope', 'Basement'],
			['Delta lamp', 'Garage / Shelf'],
			['Bravo beans', '']
		]);
	});
});
