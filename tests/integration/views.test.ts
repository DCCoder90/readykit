/** Saved views: CRUD, order, limits, canonical queries and isolation (Phase 9.7). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	createView,
	deleteView,
	findOwnView,
	listViews,
	MAX_VIEWS,
	moveView,
	renameView,
	viewHref
} from '#lib/server/services/views.ts';
import { listMembers, removeMember } from '#lib/server/services/collections.ts';
import type { Access } from '#lib/server/services/context.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

describe('saved views', () => {
	let ctx: TestCtx;
	let owner: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access: owner } = await ownerWithCollection(ctx.svc));
	});
	afterAll(async () => ctx.destroy());

	it('creates views with canonical queries, lists them in order, renames, moves and deletes', async () => {
		const a = await createView(ctx.svc, owner, {
			name: '  Overdue first  ',
			query: '?dir=asc&sort=due&junk=1&attention=overdue&kits=true&q=  water   jug '
		});
		expect(a).toMatchObject({
			name: 'Overdue first',
			query: 'q=water+jug&kits=1&attention=overdue&sort=due'
		});
		const b = await createView(ctx.svc, owner, { name: 'Everything', query: '' });
		const c = await createView(ctx.svc, owner, { name: 'Retired', query: 'status=retired' });
		expect(b.query).toBe('');
		expect((await listViews(ctx.svc, owner)).map((v) => v.id)).toEqual([a.id, b.id, c.id]);

		await renameView(ctx.svc, owner, b.id, { name: 'All of it' });
		await moveView(ctx.svc, owner, c.id, 'up');
		await moveView(ctx.svc, owner, a.id, 'up'); // already first: no change
		expect((await listViews(ctx.svc, owner)).map((v) => [v.id, v.name])).toEqual([
			[a.id, 'Overdue first'],
			[c.id, 'Retired'],
			[b.id, 'All of it']
		]);
		await moveView(ctx.svc, owner, a.id, 'down');
		await moveView(ctx.svc, owner, b.id, 'down'); // already last
		expect((await listViews(ctx.svc, owner)).map((v) => v.id)).toEqual([c.id, a.id, b.id]);

		await deleteView(ctx.svc, owner, c.id);
		expect((await listViews(ctx.svc, owner)).map((v) => v.id)).toEqual([a.id, b.id]);
		await expect(deleteView(ctx.svc, owner, c.id)).rejects.toMatchObject({ code: 'not_found' });
		await expect(renameView(ctx.svc, owner, c.id, { name: 'x' })).rejects.toMatchObject({
			code: 'not_found'
		});
		await expect(moveView(ctx.svc, owner, c.id, 'up')).rejects.toMatchObject({
			code: 'not_found'
		});
		await expect(moveView(ctx.svc, owner, a.id, 'sideways' as 'up')).rejects.toMatchObject({
			code: 'validation'
		});

		expect(await findOwnView(ctx.svc, owner.userId, a.id)).toMatchObject({
			collection_id: owner.collectionId,
			query: a.query
		});
		expect(viewHref('c1', '')).toBe('/c/c1/items');
		expect(viewHref('c1', 'kits=1')).toBe('/c/c1/items?kits=1');
	});

	it('titles are 1–60 characters', async () => {
		for (const name of ['', '   ', 'x'.repeat(61)])
			await expect(createView(ctx.svc, owner, { name, query: '' })).rejects.toMatchObject({
				code: 'validation'
			});
		const v = await createView(ctx.svc, owner, { name: 'y'.repeat(60), query: '' });
		await expect(renameView(ctx.svc, owner, v.id, { name: '' })).rejects.toMatchObject({
			code: 'validation'
		});
		await deleteView(ctx.svc, owner, v.id);
	});

	it(`keeps at most ${MAX_VIEWS} per person and collection`, async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		for (let i = 0; i < MAX_VIEWS; i++)
			await createView(ctx.svc, access, { name: `v${i}`, query: `status=active` });
		await expect(
			createView(ctx.svc, access, { name: 'one more', query: '' })
		).rejects.toMatchObject({ code: 'too_many_views' });
		// another person in the same collection has their own allowance
		const editor = await memberAccess(ctx.svc, access.collectionId, 'editor');
		await createView(ctx.svc, editor, { name: 'mine', query: '' });
	});

	it('views are private: other people, other collections and calendar tokens see none', async () => {
		const mine = await createView(ctx.svc, owner, { name: 'Private', query: 'kits=1' });
		// a viewer may save views (reading is enough), and sees only their own
		const viewer = await memberAccess(ctx.svc, owner.collectionId, 'viewer');
		const theirs = await createView(ctx.svc, viewer, { name: 'Viewer view', query: '' });
		expect((await listViews(ctx.svc, viewer)).map((v) => v.id)).toEqual([theirs.id]);
		expect((await listViews(ctx.svc, owner)).map((v) => v.id)).not.toContain(theirs.id);

		for (const op of [
			() => renameView(ctx.svc, viewer, mine.id, { name: 'Taken' }),
			() => deleteView(ctx.svc, viewer, mine.id),
			() => moveView(ctx.svc, viewer, mine.id, 'down')
		])
			await expect(op()).rejects.toMatchObject({ code: 'not_found' });
		expect(await findOwnView(ctx.svc, viewer.userId, mine.id)).toBeNull();

		// the same person in another collection has a separate list
		const other = await ownerWithCollection(ctx.svc);
		const elsewhere = await memberAccess(ctx.svc, other.collection.id, 'editor');
		expect(await listViews(ctx.svc, { ...owner, collectionId: other.collection.id })).toEqual([]);
		expect(await listViews(ctx.svc, elsewhere)).toEqual([]);

		await expect(listViews(ctx.svc, { ...owner, tokenScope: 'ical' })).rejects.toMatchObject({
			code: 'forbidden'
		});
		expect((await listViews(ctx.svc, owner)).map((v) => v.name)).toContain('Private');
	});

	it('removing a member drops their views of that collection; deleting a user drops them all', async () => {
		const editor = await memberAccess(ctx.svc, owner.collectionId, 'editor');
		await createView(ctx.svc, editor, { name: 'Soon gone', query: '' });
		const m = (await listMembers(ctx.svc, owner)).find((x) => x.user_id === editor.userId)!;
		await removeMember(ctx.svc, owner, m.membership_id);
		const left = await ctx.svc.db
			.selectFrom('saved_views')
			.select('id')
			.where('user_id', '=', editor.userId)
			.execute();
		expect(left).toEqual([]);

		const viewer = await memberAccess(ctx.svc, owner.collectionId, 'viewer');
		await createView(ctx.svc, viewer, { name: 'Cascade', query: '' });
		await ctx.svc.db.deleteFrom('memberships').where('user_id', '=', viewer.userId).execute();
		await ctx.svc.db.deleteFrom('users').where('id', '=', viewer.userId).execute();
		const rows = await ctx.svc.db
			.selectFrom('saved_views')
			.select('id')
			.where('user_id', '=', viewer.userId)
			.execute();
		expect(rows).toEqual([]);
	});
});
