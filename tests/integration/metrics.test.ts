import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createItem } from '#lib/server/services/items.ts';
import { addBatch } from '#lib/server/services/batches.ts';
import { createPoint, recordInspection } from '#lib/server/services/inspections.ts';
import { useItem } from '#lib/server/services/usage.ts';
import { addShopping } from '#lib/server/services/shopping.ts';
import { createGroup } from '#lib/server/services/groups.ts';
import { dashboard } from '#lib/server/services/dashboard.ts';
import { collectionStats, type Bucket } from '#lib/server/services/metrics.ts';
import { createToken } from '#lib/server/services/tokens.ts';
import { GET } from '../../src/routes/api/v1/stats/+server.ts';
import type { Access } from '#lib/server/services/context.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

const nonZero = (bs: Bucket[]) => bs.filter((b) => b.count > 0);
const NOW = new Date('2026-06-15T12:00:00.000Z'); // Monday; 07:00 in Chicago

describe('collection metrics', () => {
	let ctx: TestCtx;
	let access: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc, 'America/Chicago'));
	});
	afterAll(async () => ctx.destroy());

	it('an empty collection gives zero-filled buckets', async () => {
		ctx.clock.now = NOW;
		const s = await collectionStats(ctx.svc, access);
		expect(s).toMatchObject({
			today: '2026-06-15',
			days: 30,
			from: '2026-05-17',
			horizon_days: 90
		});
		expect(s.counts).toMatchObject({ items: 0, kits: 0, batches: 0, overdue: 0 });
		expect(s.usage?.unit).toBe('day');
		expect(s.usage?.buckets).toHaveLength(30);
		expect(s.usage?.buckets[0]).toEqual({ start: '2026-05-17', count: 0 });
		expect(s.usage?.by_reason).toMatchObject({ trip: 0, rotation: 0, other: 0 });
		expect(s.activity?.items_added.map((b) => b.start)).toEqual([
			'2026-05-11',
			'2026-05-18',
			'2026-05-25',
			'2026-06-01',
			'2026-06-08',
			'2026-06-15'
		]);
		expect(s.expiries?.weeks).toHaveLength(13);
		expect(s.kits).toEqual({ ok: 0, due: 0, incomplete: 0, expired: 0, total: 0 });
		expect(s.inspections).toEqual({ ok: 0, attention: 0, failed: 0, total: 0 });
		expect(s.readiness).toEqual([]);
	});

	it('counts, buckets and breakdowns in the collection time zone', async () => {
		ctx.clock.now = new Date('2026-06-01T15:00:00.000Z');
		const water = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Water jug',
			unit: 'L',
			quantity: '20'
		});
		const rice = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Rice',
			tracking: 'batched'
		});
		await createItem(ctx.svc, access, { name: 'Go bag', is_kit: true });
		const expired = await addBatch(ctx.svc, access, rice.id, {
			quantity: '5',
			acquired_on: '2026-06-03',
			printed_expiry: '2026-06-10'
		});
		const soon = await addBatch(ctx.svc, access, rice.id, {
			quantity: '5',
			printed_expiry: '2026-06-24'
		});
		const later = await addBatch(ctx.svc, access, rice.id, {
			quantity: '5',
			estimated_expiry: '2026-12-01'
		});
		await addBatch(ctx.svc, access, rice.id, {
			quantity: '1',
			acquired_on: '2026-01-01',
			acquired_precision: 'year'
		});
		await addBatch(ctx.svc, access, rice.id, { quantity: '1', acquired_on: '2026-03-01' });
		await addShopping(ctx.svc, access, { text: 'Batteries' });
		await createGroup(ctx.svc, access, {
			name: 'Drinking water',
			display_unit: 'L',
			membership: 'rule',
			rule: { nameContains: 'water' },
			target_amount: '40'
		});

		ctx.clock.now = new Date('2026-04-01T15:00:00.000Z');
		await useItem(ctx.svc, access, water.id, { reason: 'other', quantity: '1' });
		ctx.clock.now = new Date('2026-06-10T15:00:00.000Z');
		await useItem(ctx.svc, access, water.id, { reason: 'trip', quantity: '1' });
		ctx.clock.now = new Date('2026-06-12T15:00:00.000Z');
		// one Use drawing from two batches counts once
		await useItem(ctx.svc, access, rice.id, {
			reason: 'trip',
			lines: [
				{ batch_id: soon.id, quantity: '1' },
				{ batch_id: later.id, quantity: '1' }
			]
		});
		// 03:00 UTC on the 15th is still the 14th in Chicago
		ctx.clock.now = new Date('2026-06-15T03:00:00.000Z');
		await useItem(ctx.svc, access, water.id, { reason: 'rotation', quantity: '1' });

		ctx.clock.now = NOW;
		const point = await createPoint(ctx.svc, access, water.id, { name: 'Check seal' });
		for (const [performed_on, result] of [
			['2026-04-01', 'attention'],
			['2026-06-05', 'ok'],
			['2026-06-14', 'failed']
		])
			await recordInspection(ctx.svc, access, point.id, { performed_on, result });

		const s = await collectionStats(ctx.svc, access);
		const d = await dashboard(ctx.svc, access);
		expect(s.counts).toEqual({
			items: 2,
			kits: 1,
			locations: 0,
			batches: 5,
			points: 1,
			shopping_open: 1,
			overdue: d.overdue.length,
			due_soon: d.dueSoon.length,
			expiring: d.expiring.length,
			rotate_soon: d.rotateSoon.length,
			restock: d.restock.length,
			needs_first_test: d.needsFirstTest.length,
			kits_attention: d.kits.length
		});
		expect(s.counts?.expiring).toBeGreaterThan(0);
		expect(s.kits?.total).toBe(1);
		expect(s.readiness).toMatchObject([
			{
				name: 'Drinking water',
				pinned: false,
				total: { amount: 17, unit: 'L' },
				target: { amount: 40, unit: 'L' },
				progress: 0.425,
				days_of_supply: null
			}
		]);
		expect(s.expiries?.expired).toBe(1);
		expect(nonZero(s.expiries!.weeks)).toEqual([{ start: '2026-06-22', count: 1 }]);
		expect(nonZero(s.usage!.buckets)).toEqual([
			{ start: '2026-06-10', count: 1 },
			{ start: '2026-06-12', count: 1 },
			{ start: '2026-06-14', count: 1 }
		]);
		expect(s.usage).toMatchObject({ total: 3, by_reason: { trip: 2, rotation: 1, other: 0 } });
		expect(s.inspections).toEqual({ ok: 1, attention: 0, failed: 1, total: 2 });
		expect(nonZero(s.activity!.items_added)).toEqual([{ start: '2026-06-01', count: 3 }]);
		expect(nonZero(s.activity!.batches_acquired)).toEqual([{ start: '2026-06-01', count: 4 }]);
		expect(expired.acquired_on).toBe('2026-06-03');

		const q = await collectionStats(ctx.svc, access, { days: 90, horizonDays: 7 });
		expect(q.from).toBe('2026-03-18');
		expect(q.usage?.unit).toBe('week');
		expect(q.usage?.buckets[0].start).toBe('2026-03-16');
		expect(q.usage).toMatchObject({ total: 4, by_reason: { trip: 2, rotation: 1, other: 1 } });
		// the 10th, 12th and 14th (a Sunday) share the week of the 8th
		expect(nonZero(q.usage!.buckets)).toEqual([
			{ start: '2026-03-30', count: 1 },
			{ start: '2026-06-08', count: 3 }
		]);
		expect(q.inspections).toEqual({ ok: 1, attention: 1, failed: 1, total: 3 });
		expect(nonZero(q.activity!.batches_acquired)).toEqual([{ start: '2026-06-01', count: 4 }]);
		expect(q.expiries?.weeks).toHaveLength(2);
		expect(nonZero(q.expiries!.weeks)).toEqual([]);

		const y = await collectionStats(ctx.svc, access, { days: 365 });
		expect(nonZero(y.activity!.batches_acquired)).toEqual([
			{ start: '2026-02-23', count: 1 },
			{ start: '2026-06-01', count: 4 }
		]);
	});

	it('computes only the requested sections and validates options', async () => {
		ctx.clock.now = NOW;
		const s = await collectionStats(ctx.svc, access, { include: ['kits', 'usage'] });
		expect(Object.keys(s).sort()).toEqual([
			'days',
			'from',
			'horizon_days',
			'kits',
			'today',
			'usage'
		]);
		for (const days of [0, 7, 31, 366])
			await expect(collectionStats(ctx.svc, access, { days })).rejects.toMatchObject({
				code: 'validation'
			});
		for (const horizonDays of [0, 1.5, 366])
			await expect(collectionStats(ctx.svc, access, { horizonDays })).rejects.toMatchObject({
				code: 'validation'
			});
		const viewer = await memberAccess(ctx.svc, access.collectionId, 'viewer');
		expect((await collectionStats(ctx.svc, viewer, { include: ['counts'] })).counts?.items).toBe(2);
	});

	it('GET /api/v1/stats with a token', async () => {
		ctx.clock.now = NOW;
		const { token } = await createToken(ctx.svc, access, { name: 'charts', scope: 'read' });
		const call = async (qs: string, auth = `Bearer ${token}`) => {
			const url = new URL(`http://x/api/v1/stats${qs}`);
			const res = await GET({
				request: new Request(url, { headers: auth ? { authorization: auth } : {} }),
				url,
				locals: { app: { svc: ctx.svc } }
			} as unknown as Parameters<typeof GET>[0]);
			return { status: res.status, body: (await res.json()) as Record<string, unknown> };
		};
		const all = await call('');
		expect(all.status).toBe(200);
		expect(all.body).toMatchObject({ today: '2026-06-15', days: 30, counts: { items: 2 } });
		const some = await call('?days=90&horizon=14&include=usage,%20inspections');
		expect(some.status).toBe(200);
		expect(Object.keys(some.body).sort()).toEqual([
			'days',
			'from',
			'horizon_days',
			'inspections',
			'today',
			'usage'
		]);
		expect(some.body).toMatchObject({ days: 90, horizon_days: 14, usage: { unit: 'week' } });
		for (const qs of ['?days=7', '?days=abc', '?horizon=-1', '?horizon=999', '?include=spend'])
			expect(await call(qs)).toMatchObject({ status: 400, body: { error: 'validation' } });
		expect((await call('', '')).status).toBe(401);
	});
});
