/** API / calendar tokens: hashing, scopes, revocation, membership (PLAN › REST API, iCal). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	authenticateToken,
	calendarTokenInfo,
	createToken,
	hashToken,
	listTokens,
	resetCalendarToken,
	revokeCalendarToken,
	revokeToken
} from '#lib/server/services/tokens.ts';
import { createItem, getItem, setRestock } from '#lib/server/services/items.ts';
import { useItem } from '#lib/server/services/usage.ts';
import { listShopping } from '#lib/server/services/shopping.ts';
import { removeMember, listMembers } from '#lib/server/services/collections.ts';
import { apiAccess } from '#lib/server/api.ts';
import type { Access } from '#lib/server/services/context.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

describe('tokens', () => {
	let ctx: TestCtx;
	let owner: Access;
	let itemId: string;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access: owner } = await ownerWithCollection(ctx.svc));
		itemId = (
			await createItem(ctx.svc, owner, { consumable: true, name: 'Flashlight', quantity: '3' })
		).id;
	});
	afterAll(async () => ctx.destroy());

	it('stores only a hash; the plain token is returned once and authenticates', async () => {
		const { token, view } = await createToken(ctx.svc, owner, { name: 'Assistant', scope: 'read' });
		expect(token).toMatch(/^rk_[A-Za-z0-9_-]{43}$/);
		const row = await ctx.svc.db
			.selectFrom('api_tokens')
			.selectAll()
			.where('id', '=', view.id)
			.executeTakeFirstOrThrow();
		expect(row.token_hash).toBe(hashToken(token));
		expect(JSON.stringify(row)).not.toContain(token);
		const a = await authenticateToken(ctx.svc, token, 'api');
		expect(a).toMatchObject({
			userId: owner.userId,
			collectionId: owner.collectionId,
			role: 'owner',
			tokenScope: 'read'
		});
	});

	it('read tokens read but cannot write; write tokens write', async () => {
		const read = await authenticateToken(
			ctx.svc,
			(await createToken(ctx.svc, owner, { name: 'r', scope: 'read' })).token,
			'api'
		);
		expect((await getItem(ctx.svc, read, itemId)).name).toBe('Flashlight');
		await expect(
			useItem(ctx.svc, read, itemId, { reason: 'trip', quantity: '1' })
		).rejects.toMatchObject({ code: 'forbidden' });
		await expect(setRestock(ctx.svc, read, itemId, { restock_flag: true })).rejects.toMatchObject({
			code: 'forbidden'
		});
		const write = await authenticateToken(
			ctx.svc,
			(await createToken(ctx.svc, owner, { name: 'w', scope: 'write' })).token,
			'api'
		);
		await useItem(ctx.svc, write, itemId, { reason: 'trip', quantity: '1' });
		expect((await getItem(ctx.svc, write, itemId)).quantity).toBe(2);
	});

	it('a viewer can only create read tokens, and a token never lifts the role', async () => {
		const viewer = await memberAccess(ctx.svc, owner.collectionId, 'viewer');
		await expect(createToken(ctx.svc, viewer, { name: 'x', scope: 'write' })).rejects.toMatchObject(
			{ code: 'forbidden' }
		);
		const { token } = await createToken(ctx.svc, viewer, { name: 'x', scope: 'read' });
		// even if a write-scoped row existed, the viewer role still blocks writes
		await ctx.svc.db
			.updateTable('api_tokens')
			.set({ scope: 'write' })
			.where('token_hash', '=', hashToken(token))
			.execute();
		const a = await authenticateToken(ctx.svc, token, 'api');
		await expect(
			useItem(ctx.svc, a, itemId, { reason: 'trip', quantity: '1' })
		).rejects.toMatchObject({ code: 'forbidden' });
	});

	it('tokens cannot manage tokens', async () => {
		const a = await authenticateToken(
			ctx.svc,
			(await createToken(ctx.svc, owner, { name: 'w2', scope: 'write' })).token,
			'api'
		);
		await expect(createToken(ctx.svc, a, { name: 'y', scope: 'read' })).rejects.toMatchObject({
			code: 'forbidden'
		});
		await expect(listTokens(ctx.svc, a)).rejects.toMatchObject({ code: 'forbidden' });
		await expect(resetCalendarToken(ctx.svc, a)).rejects.toMatchObject({ code: 'forbidden' });
	});

	it('validation: name required, scope read|write only', async () => {
		await expect(createToken(ctx.svc, owner, { name: '', scope: 'read' })).rejects.toMatchObject({
			code: 'validation'
		});
		await expect(createToken(ctx.svc, owner, { name: 'cal', scope: 'ical' })).rejects.toMatchObject(
			{ code: 'validation' }
		);
	});

	it('revoked, malformed and unknown tokens are unauthorized; others’ tokens cannot be revoked', async () => {
		const { token, view } = await createToken(ctx.svc, owner, { name: 'temp', scope: 'read' });
		const other = await memberAccess(ctx.svc, owner.collectionId, 'editor');
		await expect(revokeToken(ctx.svc, other, view.id)).rejects.toMatchObject({ code: 'not_found' });
		await revokeToken(ctx.svc, owner, view.id);
		await expect(revokeToken(ctx.svc, owner, view.id)).rejects.toMatchObject({ code: 'not_found' });
		for (const t of [token, 'rk_' + 'a'.repeat(43), 'not a token', ''])
			await expect(authenticateToken(ctx.svc, t, 'api')).rejects.toMatchObject({
				code: 'unauthorized'
			});
		expect((await listTokens(ctx.svc, owner)).map((t) => t.name)).not.toContain('temp');
		expect((await listTokens(ctx.svc, other)).map((t) => t.name)).toEqual([]);
	});

	it('a removed member’s tokens stop working', async () => {
		const editor = await memberAccess(ctx.svc, owner.collectionId, 'editor');
		const { token } = await createToken(ctx.svc, editor, { name: 'e', scope: 'write' });
		await authenticateToken(ctx.svc, token, 'api');
		const m = (await listMembers(ctx.svc, owner)).find((x) => x.user_id === editor.userId)!;
		await removeMember(ctx.svc, owner, m.membership_id);
		await expect(authenticateToken(ctx.svc, token, 'api')).rejects.toMatchObject({
			code: 'unauthorized'
		});
	});

	it('a token only opens its own collection', async () => {
		const other = await ownerWithCollection(ctx.svc);
		const foreign = (await createItem(ctx.svc, other.access, { consumable: true, name: 'Theirs' }))
			.id;
		const a = await authenticateToken(
			ctx.svc,
			(await createToken(ctx.svc, owner, { name: 'mine', scope: 'write' })).token,
			'api'
		);
		await expect(getItem(ctx.svc, a, foreign)).rejects.toMatchObject({ code: 'not_found' });
	});

	it('calendar tokens: only for the feed, reset replaces the old link, revoke turns it off', async () => {
		expect(await calendarTokenInfo(ctx.svc, owner)).toBeNull();
		const first = await resetCalendarToken(ctx.svc, owner);
		const cal = await authenticateToken(ctx.svc, first, 'ical');
		expect(cal.tokenScope).toBe('ical');
		await expect(getItem(ctx.svc, cal, itemId)).rejects.toMatchObject({ code: 'forbidden' });
		await expect(authenticateToken(ctx.svc, first, 'api')).rejects.toMatchObject({
			code: 'unauthorized'
		});
		const api = (await createToken(ctx.svc, owner, { name: 'api', scope: 'read' })).token;
		await expect(authenticateToken(ctx.svc, api, 'ical')).rejects.toMatchObject({
			code: 'unauthorized'
		});
		expect(await calendarTokenInfo(ctx.svc, owner)).toMatchObject({
			last_used_at: expect.any(String) as string
		});
		expect((await listTokens(ctx.svc, owner)).map((t) => t.scope)).not.toContain('ical');

		const second = await resetCalendarToken(ctx.svc, owner);
		await expect(authenticateToken(ctx.svc, first, 'ical')).rejects.toMatchObject({
			code: 'unauthorized'
		});
		await authenticateToken(ctx.svc, second, 'ical');
		await revokeCalendarToken(ctx.svc, owner);
		await expect(authenticateToken(ctx.svc, second, 'ical')).rejects.toMatchObject({
			code: 'unauthorized'
		});
		expect(await calendarTokenInfo(ctx.svc, owner)).toBeNull();
	});

	it('last use is recorded at most once a minute', async () => {
		const { token, view } = await createToken(ctx.svc, owner, { name: 'clock', scope: 'read' });
		const lastUsed = async () =>
			(
				await ctx.svc.db
					.selectFrom('api_tokens')
					.select('last_used_at')
					.where('id', '=', view.id)
					.executeTakeFirstOrThrow()
			).last_used_at;
		await authenticateToken(ctx.svc, token, 'api');
		const first = await lastUsed();
		ctx.clock.now = new Date(ctx.clock.now.getTime() + 30_000);
		await authenticateToken(ctx.svc, token, 'api');
		expect(await lastUsed()).toBe(first);
		ctx.clock.now = new Date(ctx.clock.now.getTime() + 61_000);
		await authenticateToken(ctx.svc, token, 'api');
		expect(await lastUsed()).toBe(ctx.clock.now.toISOString());
	});

	it('restock flag through the API service adds the shopping row; clearing removes it', async () => {
		const write = await authenticateToken(
			ctx.svc,
			(await createToken(ctx.svc, owner, { name: 'rs', scope: 'write' })).token,
			'api'
		);
		const it = await setRestock(ctx.svc, write, itemId, {
			restock_flag: true,
			restock_reason: 'batteries corroded'
		});
		expect(it).toMatchObject({ restock_flag: 1, restock_reason: 'batteries corroded' });
		// the flag is required and must be a real boolean: a body without it must not clear it
		for (const body of [
			{ restock_reason: 'low' },
			{},
			{ restock_flag: 'yes' },
			{ restock_flag: 1 }
		])
			await expect(setRestock(ctx.svc, write, itemId, body)).rejects.toMatchObject({
				code: 'validation'
			});
		expect(await getItem(ctx.svc, write, itemId)).toMatchObject({
			restock_flag: 1,
			restock_reason: 'batteries corroded'
		});
		const open = () =>
			listShopping(ctx.svc, owner, { status: 'open' }).then((r) =>
				r.filter((x) => x.item_id === itemId)
			);
		expect(await open()).toMatchObject([{ reason: 'restock_flag', source: 'auto' }]);
		await setRestock(ctx.svc, write, itemId, { restock_flag: false, restock_reason: 'ignored' });
		expect((await getItem(ctx.svc, owner, itemId)).restock_reason).toBeNull();
		expect(await open()).toEqual([]);
	});

	it('apiAccess reads the Bearer header and refuses anything else', async () => {
		const { token } = await createToken(ctx.svc, owner, { name: 'hdr', scope: 'read' });
		const ev = (h?: string) =>
			({
				request: new Request('http://x/api/v1/me', { headers: h ? { authorization: h } : {} }),
				locals: { app: { svc: ctx.svc } }
			}) as unknown as Parameters<typeof apiAccess>[0];
		expect((await apiAccess(ev(`Bearer ${token}`))).tokenScope).toBe('read');
		expect((await apiAccess(ev(`bearer ${token}`))).tokenScope).toBe('read');
		for (const h of [undefined, token, `Basic ${token}`, 'Bearer '])
			await expect(apiAccess(ev(h))).rejects.toMatchObject({ code: 'unauthorized' });
	});
});
