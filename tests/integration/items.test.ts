import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	createItem,
	getItemDetail,
	listItems,
	moveItem,
	quantityOf,
	updateItem,
	getItem
} from '#lib/server/services/items.ts';
import {
	addBatch,
	deleteBatch,
	effectiveExpiry,
	listBatches,
	updateBatch
} from '#lib/server/services/batches.ts';
import { createLocation } from '#lib/server/services/locations.ts';
import { createTaxonomy } from '#lib/server/services/taxonomy.ts';
import { listHistory } from '#lib/server/services/history.ts';
import { createTestCtx, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

describe('items and batches', () => {
	let ctx: TestCtx;
	beforeAll(async () => {
		ctx = await createTestCtx();
	});
	afterAll(async () => ctx.destroy());

	it('creates an item with category, tags, location, decimal quantity and size', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const loc = await createLocation(ctx.svc, access, { name: 'Basement' });
		const cat = await createTaxonomy(ctx.svc, access, 'category', {
			name: 'Water',
			color: '#3366ff'
		});
		const t1 = await createTaxonomy(ctx.svc, access, 'tag', { name: 'drinking' });
		const item = await createItem(ctx.svc, access, {
			name: 'Water jug',
			unit: 'jug',
			size_amount: '5',
			size_unit: 'GAL',
			quantity: '2.5',
			category_id: cat.id,
			location_id: loc.id,
			tags: [t1.id, t1.id],
			min_quantity: '2'
		});
		expect(item.quantity).toBe(2.5);
		expect(item.size_unit).toBe('gal');
		const d = await getItemDetail(ctx.svc, access, item.id);
		expect(d.qty).toBe(2.5);
		expect(d.category?.name).toBe('Water');
		expect(d.tags.map((t) => t.name)).toEqual(['drinking']);
		expect(d.locationPath.map((l) => l.name)).toEqual(['Basement']);
	});

	it('validates input', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		await expect(createItem(ctx.svc, access, { name: '' })).rejects.toMatchObject({
			code: 'validation'
		});
		await expect(createItem(ctx.svc, access, { name: 'x', quantity: '-1' })).rejects.toMatchObject({
			code: 'validation'
		});
		await expect(
			createItem(ctx.svc, access, { name: 'x', size_amount: '2', size_unit: 'smoots' })
		).rejects.toMatchObject({ code: 'validation' });
		await expect(
			createItem(ctx.svc, access, { name: 'x', tags: ['not-a-tag'] })
		).rejects.toMatchObject({ code: 'validation' });
	});

	it('sums decimal batch quantities and computes effective expiry (printed beats estimated)', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const item = await createItem(ctx.svc, access, {
			name: 'Freeze-dried meals',
			tracking: 'batched',
			unit: 'pouch'
		});
		await addBatch(ctx.svc, access, item.id, { quantity: '0.1', estimated_expiry: '2050-01-01' });
		const b2 = await addBatch(ctx.svc, access, item.id, {
			quantity: '0.2',
			printed_expiry: '2049-05-01',
			estimated_expiry: '2052-01-01'
		});
		await addBatch(ctx.svc, access, item.id, {
			quantity: 3,
			acquired_on: '2026-01-15',
			price: '12.50',
			currency: 'usd',
			vendor: 'REI'
		});
		expect(await quantityOf(ctx.svc, item)).toBe(3.3);
		const batches = await listBatches(ctx.svc, access, item.id);
		expect(batches.map((b) => b.effective_expiry)).toEqual(['2049-05-01', '2050-01-01', null]);
		expect(batches[2].currency).toBe('USD');
		expect(effectiveExpiry({ printed_expiry: null, estimated_expiry: '2030-01-01' })).toBe(
			'2030-01-01'
		);
		await updateBatch(ctx.svc, access, b2.id, { quantity: '1.25', printed_expiry: '2049-05-01' });
		expect(await quantityOf(ctx.svc, item)).toBe(4.35);
		await deleteBatch(ctx.svc, access, b2.id);
		expect(await quantityOf(ctx.svc, item)).toBe(3.1);
		await expect(
			addBatch(ctx.svc, access, (await createItem(ctx.svc, access, { name: 'simple' })).id, {
				quantity: 1
			})
		).rejects.toMatchObject({ code: 'conflict' });
	});

	it('keeps stock when switching tracking mode', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const item = await createItem(ctx.svc, access, { name: 'Batteries AA', quantity: 24 });
		const batched = await updateItem(ctx.svc, access, item.id, {
			name: 'Batteries AA',
			tracking: 'batched'
		});
		expect(await quantityOf(ctx.svc, batched)).toBe(24);
		expect(await listBatches(ctx.svc, access, item.id)).toHaveLength(1);
		await addBatch(ctx.svc, access, item.id, { quantity: 6 });
		const simple = await updateItem(ctx.svc, access, item.id, {
			name: 'Batteries AA',
			tracking: 'simple'
		});
		expect(simple.quantity).toBe(30);
		expect(await listBatches(ctx.svc, access, item.id)).toHaveLength(0);
	});

	it('records history with before/after snapshots for every write', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const a = await createLocation(ctx.svc, access, { name: 'A' });
		const b = await createLocation(ctx.svc, access, { name: 'B' });
		const item = await createItem(ctx.svc, access, { name: 'Radio', location_id: a.id });
		await updateItem(ctx.svc, access, item.id, { name: 'Hand-crank radio', location_id: a.id });
		await moveItem(ctx.svc, access, item.id, { location_id: b.id });
		const h = await listHistory(ctx.svc, access, { entityType: 'item', entityId: item.id });
		expect(h.map((e) => e.action)).toEqual(['move', 'update', 'create']);
		expect(h[2].before).toBeNull();
		expect(h[2].after?.name).toBe('Radio');
		expect(h[1].before?.name).toBe('Radio');
		expect(h[1].after?.name).toBe('Hand-crank radio');
		expect(h[0].before?.location_id).toBe(a.id);
		expect(h[0].after?.location_id).toBe(b.id);
		expect(h[0].user_id).toBe(access.userId);
	});

	it('filters lists by location subtree, category, tag and status', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const house = await createLocation(ctx.svc, access, { name: 'House' });
		const closet = await createLocation(ctx.svc, access, { name: 'Closet', parent_id: house.id });
		const tag = await createTaxonomy(ctx.svc, access, 'tag', { name: 'medical' });
		await createItem(ctx.svc, access, { name: 'Gauze', location_id: closet.id, tags: [tag.id] });
		await createItem(ctx.svc, access, { name: 'Tarp', location_id: house.id, status: 'retired' });
		expect((await listItems(ctx.svc, access, { locationId: house.id })).map((i) => i.name)).toEqual(
			['Tarp']
		);
		expect(
			(await listItems(ctx.svc, access, { locationId: house.id, subtree: true })).map((i) => i.name)
		).toEqual(['Gauze', 'Tarp']);
		expect((await listItems(ctx.svc, access, { tagId: tag.id })).map((i) => i.name)).toEqual([
			'Gauze'
		]);
		expect((await listItems(ctx.svc, access, { status: 'retired' })).map((i) => i.name)).toEqual([
			'Tarp'
		]);
	});

	it('places items inside kits, never both in a kit and a location, and prevents cycles', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const loc = await createLocation(ctx.svc, access, { name: 'Hall closet' });
		const bag = await createItem(ctx.svc, access, {
			name: 'Go bag',
			is_kit: true,
			location_id: loc.id
		});
		const inner = await createItem(ctx.svc, access, {
			name: 'First aid pouch',
			is_kit: true,
			parent_item_id: bag.id
		});
		const torch = await createItem(ctx.svc, access, {
			name: 'Flashlight',
			parent_item_id: inner.id
		});
		expect(
			(await getItemDetail(ctx.svc, access, torch.id)).locationPath.map((l) => l.name)
		).toEqual(['Hall closet']);
		await expect(
			createItem(ctx.svc, access, { name: 'x', parent_item_id: bag.id, location_id: loc.id })
		).rejects.toMatchObject({ code: 'validation' });
		await expect(
			createItem(ctx.svc, access, { name: 'x', parent_item_id: torch.id })
		).rejects.toMatchObject({ code: 'validation' });
		await expect(
			moveItem(ctx.svc, access, bag.id, { parent_item_id: inner.id })
		).rejects.toMatchObject({ code: 'cycle' });
		expect(
			(await listItems(ctx.svc, access, { locationId: loc.id, subtree: true }))
				.map((i) => i.name)
				.sort()
		).toEqual(['First aid pouch', 'Flashlight', 'Go bag']);
		expect((await getItem(ctx.svc, access, inner.id)).parent_item_id).toBe(bag.id);
	});
});
