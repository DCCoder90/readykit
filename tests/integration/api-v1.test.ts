/** Account-wide keys (D-107) and the write API (D-109), through the real /api/v1 handlers. */
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access -- assertions read untyped JSON responses */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	accessFor,
	authenticateApiToken,
	authenticateToken,
	createAccountToken,
	createToken,
	listAccountTokens,
	revokeAccountToken
} from '#lib/server/services/tokens.ts';
import * as h from '#lib/server/api-handlers.ts';
import { createCollection, listMembers, removeMember } from '#lib/server/services/collections.ts';
import { createItem, getItem } from '#lib/server/services/items.ts';
import { createGroup, getGroup } from '#lib/server/services/groups.ts';
import { newId } from '#lib/server/ids.ts';
import type { Access } from '#lib/server/services/context.ts';
import { createTestCtx, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

type Handler = (e: never) => Promise<Response>;

describe('API v1', () => {
	let ctx: TestCtx;
	let owner: Access;
	let second: string;
	let foreign: Access;
	let viewerIn: string;
	let accountWrite: string;
	let accountRead: string;

	/** Call a handler like SvelteKit would, returning status and JSON body. */
	async function call(
		handler: Handler,
		opts: {
			token: string;
			method?: string;
			params?: Record<string, string>;
			body?: unknown;
			query?: string;
			type?: string;
		}
	) {
		const url = new URL(`http://x/api/v1/test${opts.query ?? ''}`);
		const request = new Request(url, {
			method: opts.method ?? 'GET',
			headers: {
				authorization: `Bearer ${opts.token}`,
				'content-type': opts.type ?? 'application/json'
			},
			body:
				opts.body === undefined
					? undefined
					: typeof opts.body === 'string'
						? opts.body
						: JSON.stringify(opts.body)
		});
		const res = await handler({
			request,
			url,
			params: opts.params ?? {},
			locals: { app: { svc: ctx.svc } }
		} as never);
		return { status: res.status, body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any -- JSON responses
	}

	beforeAll(async () => {
		ctx = await createTestCtx();
		const o = await ownerWithCollection(ctx.svc);
		owner = o.access;
		second = (await createCollection(ctx.svc, o.user.id, { name: 'Cabin', timezone: 'UTC' })).id;
		foreign = (await ownerWithCollection(ctx.svc)).access;
		// the owner is only a viewer in a third collection
		viewerIn = foreign.collectionId;
		const now = ctx.svc.now().toISOString();
		await ctx.svc.db
			.insertInto('memberships')
			.values({
				id: newId(),
				collection_id: viewerIn,
				user_id: owner.userId,
				role: 'viewer',
				created_at: now,
				updated_at: now
			})
			.execute();
		accountWrite = (
			await createAccountToken(ctx.svc, owner.userId, { name: 'everything', scope: 'write' })
		).token;
		accountRead = (
			await createAccountToken(ctx.svc, owner.userId, { name: 'reader', scope: 'read' })
		).token;
	});
	afterAll(async () => ctx.destroy());

	describe('account-wide keys', () => {
		it('open every collection of the owner, capped by the role in each', async () => {
			const p = await authenticateApiToken(ctx.svc, accountWrite);
			expect(p).toMatchObject({ userId: owner.userId, scope: 'write', collectionId: null });
			expect(await accessFor(ctx.svc, p, owner.collectionId)).toMatchObject({ role: 'owner' });
			expect(await accessFor(ctx.svc, p, second)).toMatchObject({ role: 'owner' });
			const asViewer = await accessFor(ctx.svc, p, viewerIn);
			expect(asViewer.role).toBe('viewer');
			await expect(createItem(ctx.svc, asViewer, { name: 'nope' })).rejects.toMatchObject({
				code: 'forbidden'
			});
			const stranger = await ownerWithCollection(ctx.svc);
			await expect(accessFor(ctx.svc, p, stranger.collection.id)).rejects.toMatchObject({
				code: 'not_found'
			});
		});

		it('need a collection in the path; the older paths refuse them', async () => {
			const p = await authenticateApiToken(ctx.svc, accountRead);
			await expect(accessFor(ctx.svc, p)).rejects.toMatchObject({ code: 'validation' });
			await expect(authenticateToken(ctx.svc, accountRead, 'api')).rejects.toMatchObject({
				code: 'validation'
			});
			expect((await call(h.items.GET, { token: accountRead })).status).toBe(400);
			const ok = await call(h.items.GET, {
				token: accountRead,
				params: { cid: owner.collectionId }
			});
			expect(ok.status).toBe(200);
		});

		it('leaving one collection closes only that one', async () => {
			const p = await authenticateApiToken(ctx.svc, accountRead);
			const m = (await listMembers(ctx.svc, foreign)).find((x) => x.user_id === owner.userId)!;
			await removeMember(ctx.svc, foreign, m.membership_id);
			await expect(accessFor(ctx.svc, p, viewerIn)).rejects.toMatchObject({ code: 'not_found' });
			expect(await accessFor(ctx.svc, p, second)).toMatchObject({ role: 'owner' });
		});

		it('are listed and revoked per person; a calendar token is never one', async () => {
			const { view, token } = await createAccountToken(ctx.svc, owner.userId, {
				name: 'temp',
				scope: 'read'
			});
			expect((await listAccountTokens(ctx.svc, owner.userId)).map((t) => t.name)).toContain('temp');
			await expect(revokeAccountToken(ctx.svc, foreign.userId, view.id)).rejects.toMatchObject({
				code: 'not_found'
			});
			await revokeAccountToken(ctx.svc, owner.userId, view.id);
			await expect(authenticateApiToken(ctx.svc, token)).rejects.toMatchObject({
				code: 'unauthorized'
			});
			await expect(
				createAccountToken(ctx.svc, owner.userId, { name: 'cal', scope: 'ical' })
			).rejects.toMatchObject({ code: 'validation' });
		});

		it('/me and /collections describe the key', async () => {
			const me = await call(h.me.GET, { token: accountRead });
			expect(me.body).toMatchObject({ account_wide: true, scope: 'read', collection: null });
			expect(me.body.collections.map((c: { id: string }) => c.id).sort()).toEqual(
				[owner.collectionId, second].sort()
			);
			const bound = (await createToken(ctx.svc, owner, { name: 'b', scope: 'read' })).token;
			const meBound = await call(h.me.GET, { token: bound });
			expect(meBound.body).toMatchObject({
				account_wide: false,
				role: 'owner',
				collection: { id: owner.collectionId }
			});
			const cols = await call(h.collections.GET, { token: bound });
			expect(cols.body.collections).toHaveLength(1);
		});
	});

	describe('collection-bound keys', () => {
		it('work on the older paths and on their own {cid}, 404 on another', async () => {
			const bound = (await createToken(ctx.svc, owner, { name: 'c', scope: 'read' })).token;
			expect((await call(h.items.GET, { token: bound })).status).toBe(200);
			expect(
				(await call(h.items.GET, { token: bound, params: { cid: owner.collectionId } })).status
			).toBe(200);
			expect((await call(h.items.GET, { token: bound, params: { cid: second } })).status).toBe(404);
		});
	});

	describe('writing', () => {
		const cidOf = () => ({ cid: owner.collectionId });

		it('creates an item by names, patches only what is sent, trashes and restores it', async () => {
			const created = await call(h.items.POST, {
				token: accountWrite,
				method: 'POST',
				params: cidOf(),
				body: {
					name: 'Water jug',
					quantity: 4,
					unit: 'gal',
					consumable: true,
					category: 'Water',
					location: 'House / Pantry',
					tags: ['new:drinking'],
					create_missing: true
				}
			});
			expect(created.status).toBe(201);
			const id = created.body.item.id as string;
			expect(created.body.item).toMatchObject({ quantity: 4, consumable: 1 });

			// unknown names are refused without create_missing
			const refused = await call(h.items.POST, {
				token: accountWrite,
				method: 'POST',
				params: cidOf(),
				body: { name: 'x', category: 'Nowhere' }
			});
			expect(refused.status).toBe(400);

			const patched = await call(h.item.PATCH, {
				token: accountWrite,
				method: 'PATCH',
				params: { ...cidOf(), id },
				body: { notes: 'blue cap' }
			});
			expect(patched.status).toBe(200);
			expect(patched.body.item).toMatchObject({
				name: 'Water jug',
				notes: 'blue cap',
				quantity: 4,
				unit: 'gal',
				consumable: 1
			});
			const detail = await call(h.item.GET, { token: accountWrite, params: { ...cidOf(), id } });
			expect(detail.body.locationPath.map((l: { name: string }) => l.name)).toEqual([
				'House',
				'Pantry'
			]);
			expect(detail.body.tags.map((t: { name: string }) => t.name)).toEqual(['drinking']);

			expect(
				(
					await call(h.item.DELETE, {
						token: accountWrite,
						method: 'DELETE',
						params: { ...cidOf(), id }
					})
				).status
			).toBe(200);
			await expect(getItem(ctx.svc, owner, id)).rejects.toMatchObject({ code: 'not_found' });
			await call(h.itemRestore.POST, {
				token: accountWrite,
				method: 'POST',
				params: { ...cidOf(), id }
			});
			expect((await getItem(ctx.svc, owner, id)).name).toBe('Water jug');
		});

		it('read keys cannot write', async () => {
			const r = await call(h.items.POST, {
				token: accountRead,
				method: 'POST',
				params: cidOf(),
				body: { name: 'x' }
			});
			expect(r.status).toBe(403);
		});

		it("sets a kit's minimums to its current counts", async () => {
			const kit = await createItem(ctx.svc, owner, { name: 'API kit', is_kit: '1' });
			const inside = await createItem(ctx.svc, owner, {
				name: 'Bandages',
				parent_item_id: kit.id,
				quantity: '12'
			});
			const r = await call(h.itemMinimums.POST, {
				token: accountWrite,
				method: 'POST',
				params: { ...cidOf(), id: kit.id }
			});
			expect(r).toEqual({ status: 200, body: { changed: 1 } });
			expect((await getItem(ctx.svc, owner, inside.id)).min_quantity).toBe(12);
			const again = await call(h.itemMinimums.POST, {
				token: accountWrite,
				method: 'POST',
				params: { ...cidOf(), id: kit.id },
				body: { replace: true }
			});
			expect(again.body).toEqual({ changed: 0 });
			const notKit = await call(h.itemMinimums.POST, {
				token: accountWrite,
				method: 'POST',
				params: { ...cidOf(), id: inside.id }
			});
			expect(notKit.status).toBe(400);
			const read = await call(h.itemMinimums.POST, {
				token: accountRead,
				method: 'POST',
				params: { ...cidOf(), id: kit.id }
			});
			expect(read.status).toBe(403);
		});

		it('locations, categories, tags, points, batches and shopping', async () => {
			const t = accountWrite;
			const loc = await call(h.locations.POST, {
				token: t,
				method: 'POST',
				params: cidOf(),
				body: { name: 'Garage', kind: 'room' }
			});
			expect(loc.status).toBe(201);
			const lid = loc.body.location.id as string;
			const locPatched = await call(h.location.PATCH, {
				token: t,
				method: 'PATCH',
				params: { ...cidOf(), lid },
				body: { description: 'north wall' }
			});
			expect(locPatched.body.location).toMatchObject({
				name: 'Garage',
				kind: 'room',
				description: 'north wall'
			});

			const cat = await call(h.categories.POST, {
				token: t,
				method: 'POST',
				params: cidOf(),
				body: { name: 'Tools' }
			});
			const tid = cat.body.category.id as string;
			const renamed = await call(h.category.PATCH, {
				token: t,
				method: 'PATCH',
				params: { ...cidOf(), tid },
				body: { color: '#336699' }
			});
			expect(renamed.body.category).toMatchObject({ name: 'Tools', color: '#336699' });
			const tag = await call(h.tags.POST, {
				token: t,
				method: 'POST',
				params: cidOf(),
				body: { name: 'winter' }
			});
			expect(tag.status).toBe(201);

			const item = await call(h.items.POST, {
				token: t,
				method: 'POST',
				params: cidOf(),
				body: { name: 'Canned soup', tracking: 'batched', consumable: true, location_id: lid }
			});
			const id = item.body.item.id as string;
			const batch = await call(h.itemBatches.POST, {
				token: t,
				method: 'POST',
				params: { ...cidOf(), id },
				body: { quantity: 6, printed_expiry: '2028-01-31' }
			});
			const bid = batch.body.batch.id as string;
			const batchPatched = await call(h.batch.PATCH, {
				token: t,
				method: 'PATCH',
				params: { ...cidOf(), bid },
				body: { quantity: 5 }
			});
			expect(batchPatched.body.batch).toMatchObject({ quantity: 5, printed_expiry: '2028-01-31' });
			const batches = await call(h.itemBatches.GET, { token: t, params: { ...cidOf(), id } });
			expect(batches.body.batches).toHaveLength(1);

			const point = await call(h.itemPoints.POST, {
				token: t,
				method: 'POST',
				params: { ...cidOf(), id },
				body: { name: 'Check dents', interval_value: 6, interval_unit: 'months' }
			});
			const pid = point.body.point.id as string;
			const pointPatched = await call(h.point.PATCH, {
				token: t,
				method: 'PATCH',
				params: { ...cidOf(), pid },
				body: { checklist: '- no bulges' }
			});
			expect(pointPatched.body.point).toMatchObject({
				name: 'Check dents',
				interval_value: 6,
				checklist: '- no bulges'
			});
			const inspected = await call(h.itemInspect.POST, {
				token: t,
				method: 'POST',
				params: { ...cidOf(), id },
				body: { point: 'general', result: 'ok' }
			});
			expect(inspected.status).toBe(201);
			const history = await call(h.pointInspections.GET, {
				token: t,
				params: { ...cidOf(), pid: inspected.body.point.id }
			});
			expect(history.body.inspections).toHaveLength(1);

			const entry = await call(h.shopping.POST, {
				token: t,
				method: 'POST',
				params: cidOf(),
				body: { text: 'Can opener' }
			});
			const sid = entry.body.entry.id as string;
			const bought = await call(h.shoppingEntry.PATCH, {
				token: t,
				method: 'PATCH',
				params: { ...cidOf(), sid },
				body: { status: 'bought' }
			});
			expect(bought.status).toBe(200);

			expect(
				(await call(h.batch.DELETE, { token: t, method: 'DELETE', params: { ...cidOf(), bid } }))
					.status
			).toBe(200);
			expect(
				(await call(h.point.DELETE, { token: t, method: 'DELETE', params: { ...cidOf(), pid } }))
					.status
			).toBe(200);
			expect(
				(
					await call(h.tag.DELETE, {
						token: t,
						method: 'DELETE',
						params: { ...cidOf(), tid: tag.body.tag.id }
					})
				).status
			).toBe(200);
			// a location that still holds an item is refused
			expect(
				(await call(h.location.DELETE, { token: t, method: 'DELETE', params: { ...cidOf(), lid } }))
					.status
			).toBe(409);
		});

		it('imports CSV and JSON rows; dry runs write nothing', async () => {
			const csv = 'name,location,quantity,consumable\nRope,Shed,2,no\nMatches,Shed,10,yes\n';
			const dry = await call(h.importItems.POST, {
				token: accountWrite,
				method: 'POST',
				params: cidOf(),
				body: csv,
				type: 'text/csv',
				query: '?dry_run=1'
			});
			expect(dry.body).toMatchObject({
				dry_run: true,
				counts: { create: 2 },
				new_locations: ['Shed']
			});
			const real = await call(h.importItems.POST, {
				token: accountWrite,
				method: 'POST',
				params: cidOf(),
				body: csv,
				type: 'text/csv'
			});
			expect(real.body.counts).toMatchObject({ create: 2, error: 0 });
			const again = await call(h.importItems.POST, {
				token: accountWrite,
				method: 'POST',
				params: cidOf(),
				body: { rows: [{ name: 'Rope', location: 'Shed', quantity: 3 }] }
			});
			expect(again.body.counts).toMatchObject({ update: 1, create: 0 });
			const bad = await call(h.importItems.POST, {
				token: accountWrite,
				method: 'POST',
				params: cidOf(),
				body: { rows: [{ name: '' }] }
			});
			expect(bad.status).toBe(400);
		});
	});

	describe('barcodes (#2)', () => {
		const cidOf = () => ({ cid: owner.collectionId });

		it('write key adds, lists and removes a code; read key lists and resolves', async () => {
			const item = await createItem(ctx.svc, owner, { name: 'Black beans' });
			const added = await call(h.itemBarcodes.POST, {
				token: accountWrite,
				method: 'POST',
				params: { ...cidOf(), id: item.id },
				body: { code: '4006381333931', symbology: 'ean13' }
			});
			expect(added.status).toBe(201);
			expect(added.body.barcode).toMatchObject({
				code: '4006381333931',
				symbology: 'ean13',
				item_id: item.id
			});
			const bcid = added.body.barcode.id as string;

			// a read key can list the item's codes
			const list = await call(h.itemBarcodes.GET, {
				token: accountRead,
				params: { ...cidOf(), id: item.id }
			});
			expect(list.body.barcodes.map((b: { code: string }) => b.code)).toEqual(['4006381333931']);

			// a read key can resolve a code to the live item carrying it (same as the web scan page)
			const resolved = await call(h.collectionBarcode.GET, {
				token: accountRead,
				params: { ...cidOf(), code: '4006381333931' }
			});
			expect(resolved.body.items).toEqual([{ id: item.id, name: 'Black beans' }]);

			// delete it
			expect(
				(
					await call(h.itemBarcode.DELETE, {
						token: accountWrite,
						method: 'DELETE',
						params: { ...cidOf(), id: item.id, bcid }
					})
				).status
			).toBe(200);
			const after = await call(h.itemBarcodes.GET, {
				token: accountWrite,
				params: { ...cidOf(), id: item.id }
			});
			expect(after.body.barcodes).toEqual([]);
			const gone = await call(h.collectionBarcode.GET, {
				token: accountRead,
				params: { ...cidOf(), code: '4006381333931' }
			});
			expect(gone.body.items).toEqual([]);
		});

		it('a code already on another item is a 409 conflict', async () => {
			const a = await createItem(ctx.svc, owner, { name: 'Soup A' });
			const b = await createItem(ctx.svc, owner, { name: 'Soup B' });
			await call(h.itemBarcodes.POST, {
				token: accountWrite,
				method: 'POST',
				params: { ...cidOf(), id: a.id },
				body: { code: 'DUP-1' }
			});
			const dup = await call(h.itemBarcodes.POST, {
				token: accountWrite,
				method: 'POST',
				params: { ...cidOf(), id: b.id },
				body: { code: 'DUP-1' }
			});
			expect(dup.status).toBe(409);
			expect(dup.body.error).toBe('conflict');
		});

		it('a read key cannot add a code; an invalid code is rejected', async () => {
			const item = await createItem(ctx.svc, owner, { name: 'Rice' });
			const ro = await call(h.itemBarcodes.POST, {
				token: accountRead,
				method: 'POST',
				params: { ...cidOf(), id: item.id },
				body: { code: 'RO-1' }
			});
			expect(ro.status).toBe(403);
			const bad = await call(h.itemBarcodes.POST, {
				token: accountWrite,
				method: 'POST',
				params: { ...cidOf(), id: item.id },
				body: { code: 'has space' }
			});
			expect(bad.status).toBe(400);
		});
	});

	describe('groups (#3)', () => {
		const cidOf = () => ({ cid: owner.collectionId });

		it('write key creates, partially PATCHes (daily need untouched), reads back, deletes', async () => {
			const water = await createItem(ctx.svc, owner, {
				name: 'Water jug',
				quantity: '42',
				unit: 'gal'
			});
			const created = await call(h.groups.POST, {
				token: accountWrite,
				method: 'POST',
				params: cidOf(),
				body: {
					name: 'Drinking water',
					display_unit: 'gal',
					membership: 'manual',
					target_amount: 90,
					daily_need: 3
				}
			});
			expect(created.status).toBe(201);
			const gid = created.body.group.id as string;
			expect(created.body.group).toMatchObject({
				name: 'Drinking water',
				display_unit: 'gal',
				target_amount: 90,
				daily_need: 3
			});

			// a manual member with a measurable amount
			const addMem = await call(h.groupMembers.POST, {
				token: accountWrite,
				method: 'POST',
				params: { ...cidOf(), gid },
				body: { item_id: water.id }
			});
			expect(addMem.status).toBe(201);

			// partial PATCH: change the target from 90 to 21; the daily need stays 3
			const patched = await call(h.group.PATCH, {
				token: accountWrite,
				method: 'PATCH',
				params: { ...cidOf(), gid },
				body: { target_amount: 21 }
			});
			expect(patched.status).toBe(200);
			expect(patched.body.group).toMatchObject({
				name: 'Drinking water',
				target_amount: 21,
				daily_need: 3
			});

			// read the group back: progress and days of supply follow the new target and the untouched need
			const all = await call(h.groups.GET, { token: accountRead, params: cidOf() });
			const entry = all.body.groups.find((g: { group: { id: string } }) => g.group.id === gid);
			expect(entry.total_in_display_unit).toBe(42);
			expect(entry.progress).toBe(2); // 42 / 21
			expect(entry.days_of_supply).toBe(14); // 42 / 3

			// remove the member, then delete the group
			expect(
				(
					await call(h.groupMember.DELETE, {
						token: accountWrite,
						method: 'DELETE',
						params: { ...cidOf(), gid, iid: water.id }
					})
				).status
			).toBe(200);
			expect(
				(
					await call(h.group.DELETE, {
						token: accountWrite,
						method: 'DELETE',
						params: { ...cidOf(), gid }
					})
				).status
			).toBe(200);
			await expect(getGroup(ctx.svc, owner, gid)).rejects.toMatchObject({ code: 'not_found' });
		});

		it('a read key can GET groups but cannot create or change them', async () => {
			const roCreate = await call(h.groups.POST, {
				token: accountRead,
				method: 'POST',
				params: cidOf(),
				body: { name: 'x', display_unit: 'gal', membership: 'manual' }
			});
			expect(roCreate.status).toBe(403);
			const g = await createGroup(ctx.svc, owner, {
				name: 'ro group',
				display_unit: 'gal',
				membership: 'manual'
			});
			const roPatch = await call(h.group.PATCH, {
				token: accountRead,
				method: 'PATCH',
				params: { ...cidOf(), gid: g.id },
				body: { target_amount: 5 }
			});
			expect(roPatch.status).toBe(403);
			expect((await call(h.groups.GET, { token: accountRead, params: cidOf() })).status).toBe(200);
		});

		it('rejects a zero or negative target, leaving the stored value unchanged', async () => {
			const g = await createGroup(ctx.svc, owner, {
				name: 'valid group',
				display_unit: 'gal',
				membership: 'manual',
				target_amount: 10
			});
			const zero = await call(h.group.PATCH, {
				token: accountWrite,
				method: 'PATCH',
				params: { ...cidOf(), gid: g.id },
				body: { target_amount: 0 }
			});
			expect(zero.status).toBe(400);
			const neg = await call(h.groups.POST, {
				token: accountWrite,
				method: 'POST',
				params: cidOf(),
				body: { name: 'bad', display_unit: 'gal', membership: 'manual', target_amount: -5 }
			});
			expect(neg.status).toBe(400);
			expect((await getGroup(ctx.svc, owner, g.id)).target_amount).toBe(10);
		});
	});
});
