/** Kits checked against their contents' minimums, setting them in one go, and bulk moves (D-110). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bulkMoveItems, createItem, getItem, updateItem } from '#lib/server/services/items.ts';
import { addBatch } from '#lib/server/services/batches.ts';
import { createLocation } from '#lib/server/services/locations.ts';
import { kitStatus, setKitMinimums, templateFromKit } from '#lib/server/services/kits.ts';
import { listHistory } from '#lib/server/services/history.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';
import type { Access } from '#lib/server/services/context.ts';

describe('kits checked against minimums', () => {
	let ctx: TestCtx;
	let access: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc));
	});
	afterAll(async () => ctx.destroy());

	const kitOf = (name: string, extra: Record<string, unknown> = {}) =>
		createItem(ctx.svc, access, { name, is_kit: '1', ...extra });
	const put = (kitId: string, name: string, extra: Record<string, unknown> = {}) =>
		createItem(ctx.svc, access, { name, parent_item_id: kitId, quantity: '1', ...extra });

	it('an item below its minimum makes the kit incomplete; no minimum is not checked', async () => {
		const kit = await kitOf('Car kit');
		await put(kit.id, 'Flares', { quantity: '3', min_quantity: '3' });
		const rope = await put(kit.id, 'Rope');
		let st = await kitStatus(ctx.svc, access, kit.id);
		expect(st).toMatchObject({ status: 'ok', short: [], checked: 1, unchecked: 1 });

		await updateItem(ctx.svc, access, rope.id, {
			name: 'Rope',
			parent_item_id: kit.id,
			quantity: '0',
			min_quantity: '1'
		});
		st = await kitStatus(ctx.svc, access, kit.id);
		expect(st.status).toBe('incomplete');
		expect(st.short).toEqual([{ item_id: rope.id, name: 'Rope', have: 0, min: 1 }]);
		expect(st).toMatchObject({ checked: 2, unchecked: 0 });
	});

	it('expired batches do not count; nested kits count; retired items do not', async () => {
		const kit = await kitOf('Med bag');
		const strips = await put(kit.id, 'Water filters', {
			tracking: 'batched',
			quantity: undefined,
			min_quantity: '8'
		});
		await addBatch(ctx.svc, access, strips.id, { quantity: '8', printed_expiry: '2001-01-31' });
		const inner = await kitOf('Pouch', { parent_item_id: kit.id });
		await put(inner.id, 'Gauze', { quantity: '2', min_quantity: '4' });
		await put(kit.id, 'Old thermometer', { quantity: '0', min_quantity: '1', status: 'retired' });

		const st = await kitStatus(ctx.svc, access, kit.id);
		expect(st.status).toBe('expired');
		expect(st.short.map((s) => [s.name, s.have, s.min])).toEqual([
			['Gauze', 2, 4],
			['Water filters', 0, 8]
		]);
		// the inner kit itself is not an item to count
		expect(st).toMatchObject({ checked: 2, unchecked: 0 });
	});

	it('sets minimums to current counts: blanks only unless replace; skips empty items', async () => {
		const kit = await kitOf('Hiking bag');
		const gauze = await put(kit.id, 'Trail mix', { quantity: '20' });
		const shears = await put(kit.id, 'Pocket knife', { quantity: '2', min_quantity: '1' });
		const empty = await put(kit.id, 'Fire starters', { quantity: '0' });
		const strips = await put(kit.id, 'Filters', { tracking: 'batched', quantity: undefined });
		await addBatch(ctx.svc, access, strips.id, { quantity: '8', printed_expiry: '2001-01-31' });
		await kitOf('Inner', { parent_item_id: kit.id });

		expect(await setKitMinimums(ctx.svc, access, kit.id)).toEqual({ changed: 2 });
		expect((await getItem(ctx.svc, access, gauze.id)).min_quantity).toBe(20);
		expect((await getItem(ctx.svc, access, shears.id)).min_quantity).toBe(1);
		expect((await getItem(ctx.svc, access, empty.id)).min_quantity).toBeNull();
		// expired stock still says what a full kit holds
		expect((await getItem(ctx.svc, access, strips.id)).min_quantity).toBe(8);
		const hist = await listHistory(ctx.svc, access, { entityId: gauze.id });
		expect(hist.some((h) => h.action === 'update')).toBe(true);

		expect(await setKitMinimums(ctx.svc, access, kit.id, { replace: true })).toEqual({
			changed: 1
		});
		expect((await getItem(ctx.svc, access, shears.id)).min_quantity).toBe(2);
		expect(await setKitMinimums(ctx.svc, access, kit.id, { replace: true })).toEqual({
			changed: 0
		});

		const viewer = await memberAccess(ctx.svc, access.collectionId, 'viewer');
		await expect(setKitMinimums(ctx.svc, viewer, kit.id)).rejects.toMatchObject({
			code: 'forbidden'
		});
		await expect(setKitMinimums(ctx.svc, access, gauze.id)).rejects.toMatchObject({
			code: 'validation'
		});
	});

	it('a minimum above the count puts the item on the shopping list', async () => {
		const kit = await kitOf('Water kit');
		const tabs = await put(kit.id, 'Purification tabs', { quantity: '10' });
		await setKitMinimums(ctx.svc, access, kit.id);
		await updateItem(ctx.svc, access, tabs.id, {
			name: 'Purification tabs',
			parent_item_id: kit.id,
			quantity: '4',
			min_quantity: '10'
		});
		const open = await ctx.svc.db
			.selectFrom('shopping_list')
			.select(['quantity', 'source'])
			.where('item_id', '=', tabs.id)
			.where('status', '=', 'open')
			.execute();
		expect(open).toEqual([{ quantity: 6, source: 'auto' }]);
	});

	it('saves the contents as a template, refusing names that would count each other', async () => {
		const kit = await kitOf('Go bag');
		await put(kit.id, 'Flashlight', { quantity: '2', min_quantity: '1' });
		await put(kit.id, 'Water pouch', { quantity: '6' });
		const t = await templateFromKit(ctx.svc, access, kit.id, 'Go bag');
		expect(t.lines.map((l) => [l.label, l.required_qty, l.match])).toEqual([
			['Flashlight', 1, { nameContains: 'Flashlight' }],
			['Water pouch', 6, { nameContains: 'Water pouch' }]
		]);
		expect((await getItem(ctx.svc, access, kit.id)).kit_template_id).toBeNull();

		await put(kit.id, 'Flashlight batteries');
		await expect(templateFromKit(ctx.svc, access, kit.id, 'Again')).rejects.toMatchObject({
			code: 'validation',
			message: expect.stringContaining('"Flashlight batteries"') as unknown
		});
		const bare = await kitOf('Empty kit');
		await expect(templateFromKit(ctx.svc, access, bare.id, 'X')).rejects.toMatchObject({
			code: 'validation'
		});
	});
});

describe('bulk move', () => {
	let ctx: TestCtx;
	let access: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc));
	});
	afterAll(async () => ctx.destroy());

	it('moves into a kit or a location, skips items already there, all or nothing', async () => {
		const shelf = await createLocation(ctx.svc, access, { name: 'Shelf' });
		const kit = await createItem(ctx.svc, access, {
			name: 'Bag',
			is_kit: '1',
			location_id: shelf.id
		});
		const a = await createItem(ctx.svc, access, { name: 'A', location_id: shelf.id });
		const b = await createItem(ctx.svc, access, { name: 'B', location_id: shelf.id });

		expect(
			await bulkMoveItems(ctx.svc, access, { itemIds: [a.id, b.id], target: `kit:${kit.id}` })
		).toEqual({ moved: 2 });
		let moved = await getItem(ctx.svc, access, a.id);
		expect([moved.parent_item_id, moved.location_id]).toEqual([kit.id, null]);
		expect(
			await bulkMoveItems(ctx.svc, access, { itemIds: [a.id, b.id], target: `kit:${kit.id}` })
		).toEqual({ moved: 0 });

		expect(
			await bulkMoveItems(ctx.svc, access, { itemIds: [a.id, a.id], target: shelf.id })
		).toEqual({ moved: 1 });
		moved = await getItem(ctx.svc, access, a.id);
		expect([moved.parent_item_id, moved.location_id]).toEqual([null, shelf.id]);
		const hist = await listHistory(ctx.svc, access, { entityId: a.id });
		expect(hist.filter((h) => h.action === 'move')).toHaveLength(2);

		// a kit cannot go inside itself; nothing else moves either
		await expect(
			bulkMoveItems(ctx.svc, access, { itemIds: [b.id, kit.id], target: `kit:${kit.id}` })
		).rejects.toMatchObject({ code: 'cycle' });
		await expect(
			bulkMoveItems(ctx.svc, access, { itemIds: [a.id], target: 'kit:nope' })
		).rejects.toMatchObject({ code: 'validation' });
		expect((await getItem(ctx.svc, access, a.id)).location_id).toBe(shelf.id);
		await expect(
			bulkMoveItems(ctx.svc, access, { itemIds: ['nope'], target: shelf.id })
		).rejects.toMatchObject({ code: 'not_found' });
		await expect(
			bulkMoveItems(ctx.svc, access, { itemIds: [a.id], target: '' })
		).rejects.toMatchObject({ code: 'validation' });

		const other = await ownerWithCollection(ctx.svc);
		await expect(
			bulkMoveItems(ctx.svc, other.access, { itemIds: [a.id], target: shelf.id })
		).rejects.toMatchObject({ code: 'not_found' });
	});
});
