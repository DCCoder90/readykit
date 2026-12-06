import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createItem, getItem, quantityOf, updateItem } from '#lib/server/services/items.ts';
import { addBatch, listBatches } from '#lib/server/services/batches.ts';
import { createPoint, getPoint, recordInspection } from '#lib/server/services/inspections.ts';
import { listUsage, useItem } from '#lib/server/services/usage.ts';
import { listShopping } from '#lib/server/services/shopping.ts';
import { listHistory } from '#lib/server/services/history.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';
import type { Access } from '#lib/server/services/context.ts';

describe('Use / rotate', () => {
	let ctx: TestCtx;
	let access: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc));
	});
	afterAll(async () => ctx.destroy());

	it('simple items: decrements with decimals, writes usage + history', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Lamp oil',
			unit: 'L',
			quantity: '4'
		});
		await useItem(ctx.svc, access, item.id, { reason: 'trip', quantity: '1.25', note: 'camping' });
		expect((await getItem(ctx.svc, access, item.id)).quantity).toBe(2.75);
		const u = await listUsage(ctx.svc, access, item.id);
		expect(u[0]).toMatchObject({ quantity: 1.25, reason: 'trip', note: 'camping', batch_id: null });
		expect(
			(await listHistory(ctx.svc, access, { entityId: item.id })).some((h) => h.action === 'use')
		).toBe(true);
	});

	it('only consumable items can be used; kits are never consumable', async () => {
		const tool = await createItem(ctx.svc, access, { name: 'Shovel', quantity: '1' });
		expect(tool.consumable).toBe(0);
		await expect(
			useItem(ctx.svc, access, tool.id, { reason: 'trip', quantity: '1' })
		).rejects.toMatchObject({ code: 'validation' });
		expect((await getItem(ctx.svc, access, tool.id)).quantity).toBe(1);
		await updateItem(ctx.svc, access, tool.id, { name: 'Shovel', quantity: '1', consumable: '1' });
		expect((await getItem(ctx.svc, access, tool.id)).consumable).toBe(1);
		await useItem(ctx.svc, access, tool.id, { reason: 'trip', quantity: '1' });
		await expect(
			createItem(ctx.svc, access, { name: 'Go bag', is_kit: true, consumable: true })
		).rejects.toMatchObject({ code: 'validation' });
	});

	it('concurrent uses never draw more than the stock', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Candles',
			quantity: '5'
		});
		const results = await Promise.allSettled([
			useItem(ctx.svc, access, item.id, { reason: 'trip', quantity: '3' }),
			useItem(ctx.svc, access, item.id, { reason: 'trip', quantity: '3' })
		]);
		expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		const failed = results.find((r) => r.status === 'rejected');
		expect(failed?.reason).toMatchObject({ code: 'insufficient_quantity' });
		expect((await getItem(ctx.svc, access, item.id)).quantity).toBe(2);
	});

	it('simple items: rejects more than in stock, zero and negative', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Matches',
			quantity: '2'
		});
		await expect(
			useItem(ctx.svc, access, item.id, { reason: 'trip', quantity: '3' })
		).rejects.toMatchObject({ code: 'insufficient_quantity' });
		await expect(
			useItem(ctx.svc, access, item.id, { reason: 'trip', quantity: '0' })
		).rejects.toMatchObject({ code: 'validation' });
		await expect(
			useItem(ctx.svc, access, item.id, { reason: 'trip', quantity: '-1' })
		).rejects.toMatchObject({ code: 'validation' });
		await expect(
			useItem(ctx.svc, access, item.id, { reason: 'nope', quantity: '1' })
		).rejects.toMatchObject({ code: 'validation' });
		expect((await getItem(ctx.svc, access, item.id)).quantity).toBe(2);
	});

	it('batched items: a batch must be chosen explicitly — never a default', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Rice',
			tracking: 'batched'
		});
		await addBatch(ctx.svc, access, item.id, { quantity: '5', printed_expiry: '2027-01-01' });
		await expect(
			useItem(ctx.svc, access, item.id, { reason: 'trip', quantity: '1' })
		).rejects.toMatchObject({ code: 'batch_required' });
		await expect(
			useItem(ctx.svc, access, item.id, { reason: 'trip', lines: [] })
		).rejects.toMatchObject({ code: 'batch_required' });
		await expect(
			useItem(ctx.svc, access, item.id, {
				reason: 'trip',
				lines: [{ batch_id: '', quantity: '1' }]
			})
		).rejects.toMatchObject({
			code: 'batch_required'
		});
		expect(await quantityOf(ctx.svc, await getItem(ctx.svc, access, item.id))).toBe(5);
	});

	it('batched items: uses from the chosen batches, one usage row per batch', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Beans',
			tracking: 'batched'
		});
		const a = await addBatch(ctx.svc, access, item.id, {
			quantity: '5',
			printed_expiry: '2027-01-01'
		});
		const b = await addBatch(ctx.svc, access, item.id, {
			quantity: '3',
			printed_expiry: '2026-09-01'
		});
		await useItem(ctx.svc, access, item.id, {
			reason: 'rotation',
			lines: [
				{ batch_id: a.id, quantity: '2' },
				{ batch_id: b.id, quantity: '3' }
			]
		});
		const batches = await listBatches(ctx.svc, access, item.id);
		expect(Object.fromEntries(batches.map((x) => [x.id, x.quantity]))).toEqual({
			[a.id]: 3,
			[b.id]: 0
		});
		const usage = await listUsage(ctx.svc, access, item.id);
		expect(usage.map((u) => [u.batch_id, u.quantity]).sort()).toEqual(
			[
				[a.id, 2],
				[b.id, 3]
			].sort()
		);
		// blank lines (no quantity) are ignored, as long as one real line remains
		await useItem(ctx.svc, access, item.id, {
			reason: 'trip',
			lines: [
				{ batch_id: a.id, quantity: '1' },
				{ batch_id: b.id, quantity: '' }
			]
		});
		expect((await listBatches(ctx.svc, access, item.id)).find((x) => x.id === a.id)?.quantity).toBe(
			2
		);
	});

	it('batched items: rejects batches of other items, over-use and duplicate batch lines', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Oats',
			tracking: 'batched'
		});
		const other = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Flour',
			tracking: 'batched'
		});
		const a = await addBatch(ctx.svc, access, item.id, { quantity: '2' });
		const x = await addBatch(ctx.svc, access, other.id, { quantity: '2' });
		await expect(
			useItem(ctx.svc, access, item.id, {
				reason: 'trip',
				lines: [{ batch_id: x.id, quantity: '1' }]
			})
		).rejects.toMatchObject({
			code: 'not_found'
		});
		await expect(
			useItem(ctx.svc, access, item.id, {
				reason: 'trip',
				lines: [{ batch_id: a.id, quantity: '3' }]
			})
		).rejects.toMatchObject({
			code: 'insufficient_quantity'
		});
		await expect(
			useItem(ctx.svc, access, item.id, {
				reason: 'trip',
				lines: [
					{ batch_id: a.id, quantity: '1' },
					{ batch_id: a.id, quantity: '1' }
				]
			})
		).rejects.toMatchObject({ code: 'validation' });
		expect((await listBatches(ctx.svc, access, item.id))[0].quantity).toBe(2);
	});

	it('simple items refuse batch lines', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Rope',
			quantity: '1'
		});
		await expect(
			useItem(ctx.svc, access, item.id, {
				reason: 'trip',
				lines: [{ batch_id: 'x', quantity: '1' }]
			})
		).rejects.toMatchObject({ code: 'validation' });
	});

	it('rotation can add a replacement to the shopping list', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Peanut butter',
			tracking: 'batched'
		});
		const a = await addBatch(ctx.svc, access, item.id, {
			quantity: '2',
			printed_expiry: '2026-07-01'
		});
		await useItem(ctx.svc, access, item.id, {
			reason: 'rotation',
			lines: [{ batch_id: a.id, quantity: '2' }],
			add_to_shopping: '1'
		});
		const rows = await listShopping(ctx.svc, access, { status: 'open' });
		expect(rows.find((r) => r.item_id === item.id)).toMatchObject({
			source: 'manual',
			quantity: 2,
			reason: 'rotation',
			text: 'Peanut butter'
		});
	});

	it('using the earliest-expiring batch moves a capped next_due', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Antibiotic',
			tracking: 'batched'
		});
		const soon = await addBatch(ctx.svc, access, item.id, {
			quantity: '1',
			printed_expiry: '2026-08-01'
		});
		await addBatch(ctx.svc, access, item.id, { quantity: '1', printed_expiry: '2027-03-01' });
		const p = await createPoint(ctx.svc, access, item.id, {
			name: 'Check',
			interval_value: '2',
			interval_unit: 'years',
			cap_at_expiry: '1'
		});
		await recordInspection(ctx.svc, access, p.id, { result: 'ok' });
		expect((await getPoint(ctx.svc, access, p.id)).next_due).toBe('2026-08-01');
		await useItem(ctx.svc, access, item.id, {
			reason: 'expired_disposed',
			lines: [{ batch_id: soon.id, quantity: '1' }]
		});
		expect((await getPoint(ctx.svc, access, p.id)).next_due).toBe('2027-03-01');
	});

	it('viewers cannot use; editors can', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Tape',
			quantity: '3'
		});
		const viewer = await memberAccess(ctx.svc, access.collectionId, 'viewer');
		await expect(
			useItem(ctx.svc, viewer, item.id, { reason: 'trip', quantity: '1' })
		).rejects.toMatchObject({ code: 'forbidden' });
		const editor = await memberAccess(ctx.svc, access.collectionId, 'editor');
		await useItem(ctx.svc, editor, item.id, { reason: 'trip', quantity: '1' });
		expect((await getItem(ctx.svc, access, item.id)).quantity).toBe(2);
	});

	it('"add replacement" does not duplicate an auto row for the same item', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Rice bag',
			quantity: '6',
			min_quantity: '6'
		});
		await useItem(ctx.svc, access, item.id, {
			reason: 'rotation',
			quantity: '2',
			add_to_shopping: '1'
		});
		const rows = (await listShopping(ctx.svc, access, { status: 'open' })).filter(
			(r) => r.item_id === item.id
		);
		expect(rows).toMatchObject([{ source: 'auto', reason: 'below_min', quantity: 2 }]);
	});
});
