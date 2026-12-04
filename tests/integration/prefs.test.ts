/** Per-user UI preferences (users.prefs), on the database under test. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_PREFS } from '#lib/prefs.ts';
import { getPrefs, updatePrefs } from '#lib/server/services/prefs.ts';
import { AppError } from '#lib/server/errors.ts';
import { createTestCtx, createUser, type TestCtx } from '../helpers/svc.ts';
import { testDbKind } from '../services.ts';

describe(`prefs on ${testDbKind()}`, () => {
	let ctx: TestCtx;
	beforeAll(async () => {
		ctx = await createTestCtx();
	});
	afterAll(async () => ctx.destroy());

	it('a new user (column default) has the default prefs', async () => {
		const u = await createUser(ctx.svc);
		const row = await ctx.svc.db
			.selectFrom('users')
			.select('prefs')
			.where('id', '=', u.id)
			.executeTakeFirstOrThrow();
		expect(row.prefs).toBe('{}');
		expect(await getPrefs(ctx.svc, u.id)).toEqual(DEFAULT_PREFS);
	});

	it('updates validate, merge and persist, per user', async () => {
		const a = await createUser(ctx.svc);
		const b = await createUser(ctx.svc);
		await updatePrefs(ctx.svc, a.id, { theme: 'dark', accent: '#AA3366' });
		const out = await updatePrefs(ctx.svc, a.id, {
			density: 'compact',
			nav: { pinned: ['items'] },
			dashboard: { widgets: [{ id: 'kpis', hidden: true }] }
		});
		expect(out).toEqual({
			...DEFAULT_PREFS,
			theme: 'dark',
			accent: '#aa3366',
			density: 'compact',
			nav: { order: [], hidden: [], pinned: ['items'] },
			dashboard: { widgets: [{ id: 'kpis', hidden: true }] }
		});
		expect(await getPrefs(ctx.svc, a.id)).toEqual(out);
		expect(await getPrefs(ctx.svc, b.id)).toEqual(DEFAULT_PREFS);
	});

	it('refuses invalid values and leaves the stored prefs alone', async () => {
		const u = await createUser(ctx.svc);
		await updatePrefs(ctx.svc, u.id, { theme: 'light' });
		for (const bad of [
			{ accent: 'red;background:url(x)' },
			{ theme: 'neon' },
			{ density: '' },
			{ other: 1 },
			'nope'
		]) {
			const err = await updatePrefs(ctx.svc, u.id, bad).catch((e: unknown) => e);
			expect(err).toBeInstanceOf(AppError);
			expect((err as AppError).code).toBe('validation');
		}
		expect((await getPrefs(ctx.svc, u.id)).theme).toBe('light');
	});

	it('reads a damaged stored value as defaults, field by field', async () => {
		const u = await createUser(ctx.svc);
		await ctx.svc.db
			.updateTable('users')
			.set({ prefs: '{"theme":"dark","accent":42' })
			.where('id', '=', u.id)
			.execute();
		expect(await getPrefs(ctx.svc, u.id)).toEqual(DEFAULT_PREFS);
		await ctx.svc.db
			.updateTable('users')
			.set({ prefs: '{"theme":"dark","accent":42}' })
			.where('id', '=', u.id)
			.execute();
		expect(await getPrefs(ctx.svc, u.id)).toEqual({ ...DEFAULT_PREFS, theme: 'dark' });
	});

	it('an unknown user is not found', async () => {
		await expect(getPrefs(ctx.svc, 'nobody')).rejects.toMatchObject({ code: 'not_found' });
	});
});
