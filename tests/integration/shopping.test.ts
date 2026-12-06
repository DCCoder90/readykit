import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createItem, deleteItem, restoreItem, updateItem } from '#lib/server/services/items.ts';
import { addBatch, updateBatch } from '#lib/server/services/batches.ts';
import { useItem } from '#lib/server/services/usage.ts';
import { addShopping, listShopping, setShoppingStatus } from '#lib/server/services/shopping.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';
import type { Access } from '#lib/server/services/context.ts';

describe('shopping list', () => {
	let ctx: TestCtx;
	let access: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc));
	});
	afterAll(async () => ctx.destroy());

	const openFor = async (itemId: string) =>
		(await listShopping(ctx.svc, access, { status: 'open' })).filter((r) => r.item_id === itemId);

	it('adds an auto row when stock goes below min, updates it, auto-dismisses on recovery', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Water jug',
			quantity: '4',
			min_quantity: '3'
		});
		expect(await openFor(item.id)).toHaveLength(0);
		await useItem(ctx.svc, access, item.id, { reason: 'trip', quantity: '2' });
		expect(await openFor(item.id)).toMatchObject([
			{ source: 'auto', reason: 'below_min', quantity: 1, text: 'Water jug' }
		]);
		await useItem(ctx.svc, access, item.id, { reason: 'trip', quantity: '1.5' });
		expect(await openFor(item.id)).toMatchObject([{ quantity: 2.5 }]);
		await updateItem(ctx.svc, access, item.id, {
			name: 'Water jug',
			quantity: '5',
			min_quantity: '3'
		});
		expect(await openFor(item.id)).toHaveLength(0);
		const all = (await listShopping(ctx.svc, access, {})).filter((r) => r.item_id === item.id);
		expect(all.map((r) => r.status)).toEqual(['dismissed']);
	});

	it('restock flag adds a row with its reason; clearing it dismisses', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Tarp',
			restock_flag: '1',
			restock_reason: 'torn'
		});
		expect(await openFor(item.id)).toMatchObject([
			{ source: 'auto', reason: 'restock_flag', text: 'Tarp' }
		]);
		await updateItem(ctx.svc, access, item.id, { name: 'Tarp' });
		expect(await openFor(item.id)).toHaveLength(0);
	});

	it('batched items: below min by the sum of live batches', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Rice',
			tracking: 'batched',
			min_quantity: '10'
		});
		expect(await openFor(item.id)).toMatchObject([{ quantity: 10 }]);
		const b = await addBatch(ctx.svc, access, item.id, { quantity: '8' });
		expect(await openFor(item.id)).toMatchObject([{ quantity: 2 }]);
		await updateBatch(ctx.svc, access, b.id, { quantity: '12' });
		expect(await openFor(item.id)).toHaveLength(0);
	});

	it('never duplicates auto rows; trashed and retired items drop off; restore brings the need back', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Batteries AA',
			quantity: '1',
			min_quantity: '8'
		});
		await useItem(ctx.svc, access, item.id, { reason: 'trip', quantity: '1' });
		expect(await openFor(item.id)).toHaveLength(1);
		await deleteItem(ctx.svc, access, item.id);
		expect(await openFor(item.id)).toHaveLength(0);
		await restoreItem(ctx.svc, access, item.id);
		expect(await openFor(item.id)).toHaveLength(1);
		await updateItem(ctx.svc, access, item.id, {
			name: 'Batteries AA',
			quantity: '0',
			min_quantity: '8',
			status: 'retired'
		});
		expect(await openFor(item.id)).toHaveLength(0);
	});

	it('manual rows: add, mark bought, reopen, dismiss; validation and roles', async () => {
		const r = await addShopping(ctx.svc, access, { text: 'Duct tape', quantity: '2' });
		expect(r).toMatchObject({ source: 'manual', status: 'open', quantity: 2, item_id: null });
		await setShoppingStatus(ctx.svc, access, r.id, 'bought');
		expect((await listShopping(ctx.svc, access, { status: 'bought' })).map((x) => x.id)).toContain(
			r.id
		);
		await setShoppingStatus(ctx.svc, access, r.id, 'open');
		await setShoppingStatus(ctx.svc, access, r.id, 'dismissed');
		await expect(addShopping(ctx.svc, access, { text: '' })).rejects.toMatchObject({
			code: 'validation'
		});
		await expect(setShoppingStatus(ctx.svc, access, r.id, 'eaten')).rejects.toMatchObject({
			code: 'validation'
		});

		await addShopping(ctx.svc, access, { text: 'Lamp wicks' });
		const viewer = await memberAccess(ctx.svc, access.collectionId, 'viewer');
		await expect(addShopping(ctx.svc, viewer, { text: 'x' })).rejects.toMatchObject({
			code: 'forbidden'
		});
		expect((await listShopping(ctx.svc, viewer, { status: 'open' })).length).toBeGreaterThan(0);
	});

	it('a bought or dismissed auto row stays closed until the need ends and starts again', async () => {
		const item = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Lamp oil',
			quantity: '1',
			min_quantity: '4'
		});
		const [row] = await openFor(item.id);
		await setShoppingStatus(ctx.svc, access, row.id, 'dismissed');
		// any later stock hook (an edit) must not bring it back
		await updateItem(ctx.svc, access, item.id, {
			name: 'Lamp oil',
			quantity: '1',
			min_quantity: '4',
			notes: 'x'
		});
		expect(await openFor(item.id)).toHaveLength(0);
		// need ends, then starts again -> a new row
		await updateItem(ctx.svc, access, item.id, {
			name: 'Lamp oil',
			quantity: '5',
			min_quantity: '4'
		});
		await updateItem(ctx.svc, access, item.id, {
			name: 'Lamp oil',
			quantity: '2',
			min_quantity: '4'
		});
		expect(await openFor(item.id)).toMatchObject([{ source: 'auto', quantity: 2 }]);
		// reopening a closed auto row never leaves two open rows
		const [again] = await openFor(item.id);
		await setShoppingStatus(ctx.svc, access, again.id, 'bought');
		await setShoppingStatus(ctx.svc, access, again.id, 'open');
		await updateItem(ctx.svc, access, item.id, {
			name: 'Lamp oil',
			quantity: '1',
			min_quantity: '4'
		});
		expect(await openFor(item.id)).toMatchObject([{ id: again.id, quantity: 3 }]);
	});

	it('manual rows cannot link a trashed item', async () => {
		const item = await createItem(ctx.svc, access, { consumable: true, name: 'Gone' });
		await deleteItem(ctx.svc, access, item.id);
		await expect(
			addShopping(ctx.svc, access, { text: 'Gone', item_id: item.id })
		).rejects.toMatchObject({
			code: 'not_found'
		});
	});
});
