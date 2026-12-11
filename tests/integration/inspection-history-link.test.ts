import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	linkInspectHistory,
	type HistoryRowIn,
	type InspectionRowIn
} from '#lib/server/services/inspection-history-link.ts';
import { up as migrate0006 } from '#lib/server/db/migrations/0006_history_inspection_ids.ts';
import { BACKUP_TABLES, upgradeTables, type Tables } from '#lib/server/services/backup.ts';
import { createItem } from '#lib/server/services/items.ts';
import { createPoint, recordInspection, updatePoint } from '#lib/server/services/inspections.ts';
import { listHistory } from '#lib/server/services/history.ts';
import { createTestCtx, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';
import type { Access } from '#lib/server/services/context.ts';

const T0 = '2026-06-15T12:00:00.000Z';
const inspection = (id: string, extra: Partial<InspectionRowIn> = {}): InspectionRowIn => ({
	id,
	collection_id: 'c1',
	item_id: 'i1',
	point_id: 'p1',
	performed_on: '2026-06-15',
	result: 'ok',
	notes: null,
	quantity_counted: null,
	created_at: T0,
	...extra
});
const entry = (
	id: string,
	after: Record<string, unknown>,
	extra: Partial<HistoryRowIn> = {}
): HistoryRowIn => ({
	id,
	collection_id: 'c1',
	entity_type: 'item',
	entity_id: 'i1',
	action: 'inspect',
	after: JSON.stringify({
		point: 'Gauge',
		result: 'ok',
		performed_on: '2026-06-15',
		notes: null,
		quantity_counted: null,
		next_due: null,
		...after
	}),
	at: T0,
	...extra
});
const points = [
	{ id: 'p1', name: 'Gauge' },
	{ id: 'p2', name: 'Hose' }
];
const linked = (m: Map<string, string>, id: string) =>
	m.has(id) ? (JSON.parse(m.get(id)!) as { inspection_id: string }).inspection_id : null;

describe('linking old History entries to their inspections', () => {
	it('matches the inspection recorded with the entry', () => {
		const m = linkInspectHistory([entry('h1', {})], [inspection('x1')], points);
		expect(linked(m, 'h1')).toBe('x1');
		expect(JSON.parse(m.get('h1')!)).toMatchObject({ point: 'Gauge', result: 'ok' });
	});

	it('tells same-day inspections apart by point, result, notes and recount', () => {
		const m = linkInspectHistory(
			[
				entry('h-gauge', {}),
				entry('h-hose', { point: 'Hose' }),
				entry('h-bad', { result: 'failed' }),
				entry('h-note', { notes: 'cracked' }),
				entry('h-count', { quantity_counted: 3 })
			],
			[
				inspection('x-gauge'),
				inspection('x-hose', { point_id: 'p2' }),
				inspection('x-bad', { result: 'failed' }),
				inspection('x-note', { notes: 'cracked' }),
				inspection('x-count', { quantity_counted: 3 })
			],
			points
		);
		expect(Object.fromEntries([...m.keys()].map((k) => [k, linked(m, k)]))).toEqual({
			'h-gauge': 'x-gauge',
			'h-hose': 'x-hose',
			'h-bad': 'x-bad',
			'h-note': 'x-note',
			'h-count': 'x-count'
		});
	});

	it('still matches after the point was renamed', () => {
		const m = linkInspectHistory([entry('h1', { point: 'Old name' })], [inspection('x1')], points);
		expect(linked(m, 'h1')).toBe('x1');
	});

	it('links each inspection once, nearest in time first', () => {
		const later = '2026-06-15T12:05:00.000Z';
		const m = linkInspectHistory(
			[entry('h1', {}), entry('h2', {}, { at: later })],
			[inspection('x1'), inspection('x2', { created_at: later })],
			points
		);
		expect([linked(m, 'h1'), linked(m, 'h2')]).toEqual(['x1', 'x2']);
	});

	it('leaves an entry unlinked without a clear match', () => {
		const m = linkInspectHistory(
			[
				entry('h-date', { performed_on: '2026-06-14' }),
				entry('h-late', {}, { at: '2026-06-15T12:02:00.000Z' }),
				entry('h-other-item', {}, { entity_id: 'i2' }),
				entry('h-other-coll', {}, { collection_id: 'c2' }),
				entry('h-before', {}, { at: '2026-06-15T11:59:59.000Z' })
			],
			[inspection('x1')],
			points
		);
		// h-late: x1 was recorded two minutes before it; h-before: before x1 was recorded
		expect(m.size).toBe(0);
	});

	it('ignores entries already linked and keeps their inspection out of the pool', () => {
		const m = linkInspectHistory(
			[entry('h1', { inspection_id: 'x1' }), entry('h2', {})],
			[inspection('x1')],
			points
		);
		expect(m.size).toBe(0);
	});

	it('skips other actions and unreadable snapshots', () => {
		const m = linkInspectHistory(
			[entry('h1', {}, { action: 'update' }), { ...entry('h2', {}), after: '{not json' }],
			[inspection('x1')],
			points
		);
		expect(m.size).toBe(0);
	});
});

describe('migration 0006 and the backup upgrade link stored History', () => {
	let ctx: TestCtx;
	let access: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc));
	});
	afterAll(async () => ctx.destroy());

	/** Records inspections, then strips inspection_id from their History as before 0006. */
	async function legacy() {
		const item = await createItem(ctx.svc, access, { name: 'Extinguisher' });
		const p = await createPoint(ctx.svc, access, item.id, { name: 'Gauge' });
		const a = await recordInspection(ctx.svc, access, p.id, { result: 'ok', notes: 'green' });
		ctx.clock.now = new Date(ctx.clock.now.getTime() + 60_000);
		const b = await recordInspection(ctx.svc, access, p.id, { result: 'ok', notes: 'green' });
		await updatePoint(ctx.svc, access, p.id, { name: 'Pressure gauge' });
		const rows = await ctx.svc.db
			.selectFrom('history')
			.select(['id', 'after'])
			.where('entity_id', '=', item.id)
			.where('action', '=', 'inspect')
			.execute();
		for (const r of rows) {
			const after = JSON.parse(r.after!) as Record<string, unknown>;
			delete after.inspection_id;
			await ctx.svc.db
				.updateTable('history')
				.set({ after: JSON.stringify(after) })
				.where('id', '=', r.id)
				.execute();
		}
		return { item, ids: [a.inspection.id, b.inspection.id] };
	}
	const linkedIds = async (itemId: string) =>
		(await listHistory(ctx.svc, access, { entityId: itemId }))
			.filter((e) => e.action === 'inspect')
			.map((e) => e.after?.inspection_id)
			.reverse();

	it('the migration fills in the inspection id', async () => {
		const { item, ids } = await legacy();
		expect(await linkedIds(item.id)).toEqual([undefined, undefined]);
		await migrate0006(ctx.svc.db);
		expect(await linkedIds(item.id)).toEqual(ids);
	});

	it('a backup from before 0006 gets the same links when restored', async () => {
		const { item, ids } = await legacy();
		const empty = Object.fromEntries(BACKUP_TABLES.map((t) => [t, []])) as unknown as Tables;
		const read = (t: 'history' | 'inspections' | 'inspection_points') =>
			ctx.svc.db.selectFrom(t).selectAll().execute() as unknown as Promise<Tables['history']>;
		const out = upgradeTables(
			{
				...empty,
				history: await read('history'),
				inspections: await read('inspections'),
				inspection_points: await read('inspection_points')
			},
			'0005_account_tokens'
		);
		const after = out.history
			.filter((h) => h.entity_id === item.id && h.action === 'inspect')
			.sort((x, y) => String(x.at).localeCompare(String(y.at)))
			.map((h) => (JSON.parse(String(h.after)) as { inspection_id?: string }).inspection_id);
		expect(after).toEqual(ids);
	});
});
