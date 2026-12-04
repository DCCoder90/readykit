import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	bulkTagItems,
	createItem,
	deleteItem,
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
import { createTaxonomy, listTaxonomy } from '#lib/server/services/taxonomy.ts';
import { listHistory } from '#lib/server/services/history.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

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

	it('creates and updates items with typed tag names, atomically and with history', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const rope = await createTaxonomy(ctx.svc, access, 'tag', { name: 'Rope' });
		const item = await createItem(ctx.svc, access, {
			name: 'Tarp',
			tags: [rope.id, 'new:Rain gear'],
			tags_text: 'ROPE, Camping ,'
		});
		const names = async () =>
			(await getItemDetail(ctx.svc, access, item.id)).tags.map((t) => t.name);
		expect(await names()).toEqual(['Camping', 'Rain gear', 'Rope']);
		expect((await listTaxonomy(ctx.svc, access, 'tag')).map((t) => t.name)).toEqual([
			'Camping',
			'Rain gear',
			'Rope'
		]);

		// a failing item creates no tags
		await expect(
			createItem(ctx.svc, access, { name: 'Bad', location_id: 'nope', tags: ['new:Orphan'] })
		).rejects.toMatchObject({ code: 'validation' });
		expect((await listTaxonomy(ctx.svc, access, 'tag')).map((t) => t.name)).not.toContain('Orphan');

		await updateItem(ctx.svc, access, item.id, {
			name: 'Tarp',
			tags: ['new:rain-gear', 'new:Shelter']
		});
		expect(await names()).toEqual(['Rain gear', 'Shelter']);
		const shelter = (await listTaxonomy(ctx.svc, access, 'tag')).find((t) => t.name === 'Shelter');
		const h = await listHistory(ctx.svc, access, { entityType: 'item', entityId: item.id });
		expect(h.map((e) => e.action)).toEqual(['update', 'create']);
		expect((h[0].after as { tags: string[] }).tags).toContain(shelter?.id);
		expect((h[0].before as { tags: string[] }).tags).toContain(rope.id);
		const th = await listHistory(ctx.svc, access, { entityType: 'tag', entityId: shelter?.id });
		expect(th.map((e) => e.action)).toEqual(['create']);
	});

	it('lists items that have every one of several tags; a single tagId still works', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const a = await createTaxonomy(ctx.svc, access, 'tag', { name: 'a' });
		const b = await createTaxonomy(ctx.svc, access, 'tag', { name: 'b' });
		await createItem(ctx.svc, access, { name: 'Both', tags: [a.id, b.id] });
		await createItem(ctx.svc, access, { name: 'Only A', tags: [a.id] });
		await createItem(ctx.svc, access, { name: 'None' });
		const list = async (f: Parameters<typeof listItems>[2]) =>
			(await listItems(ctx.svc, access, f)).map((i) => i.name);
		expect(await list({ tagIds: [a.id, b.id] })).toEqual(['Both']);
		expect(await list({ tagIds: [a.id] })).toEqual(['Both', 'Only A']);
		expect(await list({ tagId: a.id })).toEqual(['Both', 'Only A']);
		expect(await list({ tagId: b.id, tagIds: [a.id] })).toEqual(['Both']);
		expect(await list({ tagIds: [] })).toEqual(['Both', 'None', 'Only A']);
	});

	it('bulk tags items: adds, removes, history only for changed items', async () => {
		const { access, collection } = await ownerWithCollection(ctx.svc);
		const a = await createTaxonomy(ctx.svc, access, 'tag', { name: 'a' });
		const b = await createTaxonomy(ctx.svc, access, 'tag', { name: 'b' });
		const one = await createItem(ctx.svc, access, { name: 'One', tags: [a.id] });
		const two = await createItem(ctx.svc, access, { name: 'Two', tags: [a.id, b.id] });
		const tagNames = async (id: string) =>
			(await getItemDetail(ctx.svc, access, id)).tags.map((t) => t.name);

		// two already has b: only one changes
		expect(
			await bulkTagItems(ctx.svc, access, { itemIds: [one.id, two.id, one.id], add: [b.id] })
		).toEqual({ changed: 1 });
		expect(await tagNames(one.id)).toEqual(['a', 'b']);
		const hist = async (id: string) =>
			(await listHistory(ctx.svc, access, { entityType: 'item', entityId: id })).map(
				(e) => e.action
			);
		expect(await hist(one.id)).toEqual(['update', 'create']);
		expect(await hist(two.id)).toEqual(['create']);

		// add a new tag by name, remove a; a tag in both lists ends up removed
		expect(
			await bulkTagItems(ctx.svc, access, {
				itemIds: [one.id, two.id],
				add: ['new:Fresh', b.id],
				remove: [a.id, b.id]
			})
		).toEqual({ changed: 2 });
		expect(await tagNames(one.id)).toEqual(['Fresh']);
		expect(await tagNames(two.id)).toEqual(['Fresh']);
		const [entry] = await listHistory(ctx.svc, access, { entityType: 'item', entityId: two.id });
		expect((entry.before as { tags: string[] }).tags).toEqual([a.id, b.id].sort());
		// searchable by the new tag
		expect((await listItems(ctx.svc, access, { q: 'fresh' })).map((i) => i.name).sort()).toEqual([
			'One',
			'Two'
		]);

		// nothing to change
		expect(await bulkTagItems(ctx.svc, access, { itemIds: [one.id], remove: [a.id] })).toEqual({
			changed: 0
		});

		// other collections' items, trashed items, unknown tags, empty selections, viewers
		const other = await ownerWithCollection(ctx.svc);
		const theirs = await createItem(ctx.svc, other.access, { name: 'Theirs' });
		await expect(
			bulkTagItems(ctx.svc, access, { itemIds: [one.id, theirs.id], add: [a.id] })
		).rejects.toMatchObject({ code: 'validation' });
		expect(await tagNames(one.id)).toEqual(['Fresh']);
		const trashed = await createItem(ctx.svc, access, { name: 'Gone' });
		await deleteItem(ctx.svc, access, trashed.id);
		await expect(
			bulkTagItems(ctx.svc, access, { itemIds: [trashed.id], add: [a.id] })
		).rejects.toMatchObject({ code: 'validation' });
		await expect(
			bulkTagItems(ctx.svc, access, { itemIds: [one.id], remove: ['new:a'] })
		).rejects.toMatchObject({ code: 'validation' });
		await expect(bulkTagItems(ctx.svc, access, { itemIds: [] })).rejects.toMatchObject({
			code: 'validation'
		});
		await expect(
			bulkTagItems(ctx.svc, access, {
				itemIds: Array.from({ length: 501 }, (_, i) => `id${i}`)
			})
		).rejects.toMatchObject({ code: 'validation' });
		const viewer = await memberAccess(ctx.svc, collection.id, 'viewer');
		await expect(
			bulkTagItems(ctx.svc, viewer, { itemIds: [one.id], add: [a.id] })
		).rejects.toMatchObject({ code: 'forbidden' });
	});
});
