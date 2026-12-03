import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	createLocation,
	deleteLocation,
	findLocationBySlug,
	locationPath,
	locationTree,
	subtreeIds,
	updateLocation
} from '#lib/server/services/locations.ts';
import { createItem, deleteItem } from '#lib/server/services/items.ts';
import { listHistory } from '#lib/server/services/history.ts';
import { createTestCtx, createUser, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

describe('locations', () => {
	let ctx: TestCtx;
	beforeAll(async () => {
		ctx = await createTestCtx();
	});
	afterAll(async () => ctx.destroy());

	it('builds a tree with breadcrumbs and subtrees', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const house = await createLocation(ctx.svc, access, { name: 'House', kind: 'area' });
		const garage = await createLocation(ctx.svc, access, {
			name: 'Garage',
			kind: 'room',
			parent_id: house.id
		});
		const bin = await createLocation(ctx.svc, access, {
			name: 'Bin 3',
			kind: 'container',
			parent_id: garage.id
		});
		const shed = await createLocation(ctx.svc, access, { name: 'Shed' });
		expect((await locationPath(ctx.svc, access, bin.id)).map((l) => l.name)).toEqual([
			'House',
			'Garage',
			'Bin 3'
		]);
		expect(new Set(await subtreeIds(ctx.svc, access, house.id))).toEqual(
			new Set([house.id, garage.id, bin.id])
		);
		const tree = await locationTree(ctx.svc, access);
		expect(tree.map((t) => [t.name, t.depth])).toEqual([
			['House', 0],
			['Garage', 1],
			['Bin 3', 2],
			['Shed', 0]
		]);
		expect(bin.label_slug).toMatch(/^[a-z0-9]{10}$/);
		expect(shed.label_slug).not.toBe(bin.label_slug);
	});

	it('refuses to move a location inside itself', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const a = await createLocation(ctx.svc, access, { name: 'A' });
		const b = await createLocation(ctx.svc, access, { name: 'B', parent_id: a.id });
		await expect(
			updateLocation(ctx.svc, access, a.id, { name: 'A', parent_id: b.id })
		).rejects.toMatchObject({ code: 'cycle' });
		await expect(
			updateLocation(ctx.svc, access, a.id, { name: 'A', parent_id: a.id })
		).rejects.toMatchObject({ code: 'cycle' });
		const moved = await updateLocation(ctx.svc, access, b.id, { name: 'B', parent_id: null });
		expect(moved.parent_id).toBeNull();
		const h = await listHistory(ctx.svc, access, { entityType: 'location', entityId: b.id });
		expect(h[0].action).toBe('move');
		expect(h[0].before?.parent_id).toBe(a.id);
		expect(h[0].after?.parent_id).toBeNull();
	});

	it('only deletes empty locations', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const room = await createLocation(ctx.svc, access, { name: 'Pantry' });
		const item = await createItem(ctx.svc, access, { name: 'Rice', location_id: room.id });
		await expect(deleteLocation(ctx.svc, access, room.id)).rejects.toMatchObject({
			code: 'location_not_empty'
		});
		await deleteItem(ctx.svc, access, item.id);
		await deleteLocation(ctx.svc, access, room.id);
		expect((await locationTree(ctx.svc, access)).map((l) => l.name)).not.toContain('Pantry');
	});

	it('resolves QR slugs only for members', async () => {
		const { access, user } = await ownerWithCollection(ctx.svc);
		const loc = await createLocation(ctx.svc, access, { name: 'Closet' });
		expect(await findLocationBySlug(ctx.svc, user.id, loc.label_slug)).toEqual({
			collectionId: access.collectionId,
			locationId: loc.id
		});
		const stranger = await createUser(ctx.svc);
		expect(await findLocationBySlug(ctx.svc, stranger.id, loc.label_slug)).toBeNull();
	});
});
