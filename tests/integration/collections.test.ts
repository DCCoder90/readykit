import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	addMember,
	createCollection,
	listCollectionsForUser,
	listMembers,
	removeMember,
	setMemberRole,
	updateCollection
} from '#lib/server/services/collections.ts';
import { loadAccess } from '#lib/server/services/context.ts';
import { createItem, getItem, listItems } from '#lib/server/services/items.ts';
import { createLocation } from '#lib/server/services/locations.ts';
import {
	createTestCtx,
	createUser,
	memberAccess,
	ownerWithCollection,
	type TestCtx
} from '../helpers/svc.ts';

describe('collections and memberships', () => {
	let ctx: TestCtx;
	beforeAll(async () => {
		ctx = await createTestCtx();
	});
	afterAll(async () => ctx.destroy());

	it('creates a collection owned by its creator and lists it', async () => {
		const u = await createUser(ctx.svc);
		const c = await createCollection(ctx.svc, u.id, {
			name: 'Bug-out cabin',
			timezone: 'Europe/Berlin'
		});
		expect(c.default_unit_system).toBe('metric');
		const list = await listCollectionsForUser(ctx.svc, u.id);
		expect(list).toEqual([
			{ id: c.id, name: 'Bug-out cabin', role: 'owner', timezone: 'Europe/Berlin' }
		]);
	});

	it('validates the time zone', async () => {
		const u = await createUser(ctx.svc);
		await expect(
			createCollection(ctx.svc, u.id, { name: 'X', timezone: 'Mars/Olympus' })
		).rejects.toMatchObject({ code: 'validation' });
	});

	it('hides collections from non-members (not found, not forbidden)', async () => {
		const { collection } = await ownerWithCollection(ctx.svc);
		const stranger = await createUser(ctx.svc);
		await expect(loadAccess(ctx.svc, stranger.id, collection.id)).rejects.toMatchObject({
			code: 'not_found'
		});
	});

	it('manages members by email and protects the last owner', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const friend = await createUser(ctx.svc, 'Friend');
		const m = await addMember(ctx.svc, access, {
			email: friend.email.toUpperCase(),
			role: 'viewer'
		});
		expect(m.role).toBe('viewer');
		await expect(
			addMember(ctx.svc, access, { email: friend.email, role: 'editor' })
		).rejects.toMatchObject({ code: 'already_member' });
		await expect(
			addMember(ctx.svc, access, { email: 'nobody@example.test', role: 'editor' })
		).rejects.toMatchObject({ code: 'user_not_found' });
		await setMemberRole(ctx.svc, access, m.membership_id, 'editor');
		expect((await listMembers(ctx.svc, access)).find((x) => x.user_id === friend.id)?.role).toBe(
			'editor'
		);
		const me = (await listMembers(ctx.svc, access)).find((x) => x.user_id === access.userId)!;
		await expect(setMemberRole(ctx.svc, access, me.membership_id, 'viewer')).rejects.toMatchObject({
			code: 'last_owner'
		});
		await expect(removeMember(ctx.svc, access, me.membership_id)).rejects.toMatchObject({
			code: 'last_owner'
		});
		await removeMember(ctx.svc, access, m.membership_id);
		await expect(loadAccess(ctx.svc, friend.id, access.collectionId)).rejects.toMatchObject({
			code: 'not_found'
		});
	});

	it('enforces roles: viewers read, editors write, only owners manage', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const viewer = await memberAccess(ctx.svc, access.collectionId, 'viewer');
		const editor = await memberAccess(ctx.svc, access.collectionId, 'editor');
		const item = await createItem(ctx.svc, editor, { name: 'Lantern' });
		expect((await getItem(ctx.svc, viewer, item.id)).name).toBe('Lantern');
		await expect(createItem(ctx.svc, viewer, { name: 'Nope' })).rejects.toMatchObject({
			code: 'forbidden'
		});
		await expect(createLocation(ctx.svc, viewer, { name: 'Nope' })).rejects.toMatchObject({
			code: 'forbidden'
		});
		await expect(updateCollection(ctx.svc, editor, { name: 'Mine now' })).rejects.toMatchObject({
			code: 'forbidden'
		});
		await expect(
			addMember(ctx.svc, editor, { email: 'x@example.test', role: 'owner' })
		).rejects.toMatchObject({ code: 'forbidden' });
		const updated = await updateCollection(ctx.svc, access, {
			name: 'Main house',
			digest_time: '06:30'
		});
		expect(updated).toMatchObject({ name: 'Main house', digest_time: '06:30' });
	});

	it("isolates collections: one collection's ids are not found from another", async () => {
		const a = await ownerWithCollection(ctx.svc);
		const b = await ownerWithCollection(ctx.svc);
		const secret = await createItem(ctx.svc, a.access, { name: 'Gold coins' });
		await expect(getItem(ctx.svc, b.access, secret.id)).rejects.toMatchObject({
			code: 'not_found'
		});
		expect((await listItems(ctx.svc, b.access)).map((i) => i.name)).not.toContain('Gold coins');
		const locA = await createLocation(ctx.svc, a.access, { name: 'Vault' });
		await expect(
			createItem(ctx.svc, b.access, { name: 'Sneaky', location_id: locA.id })
		).rejects.toMatchObject({ code: 'validation' });
	});
});
