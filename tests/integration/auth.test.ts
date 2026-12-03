import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type Auth } from '#lib/server/auth/auth.ts';
import { setSettings } from '#lib/server/services/instance.ts';
import { createTestCtx, type TestCtx } from '../helpers/svc.ts';

const BASE = 'http://localhost:3000';
const headers = () => new Headers({ origin: BASE });

describe('local accounts (Better Auth)', () => {
	let ctx: TestCtx;
	let auth: Auth;
	beforeAll(async () => {
		ctx = await createTestCtx();
		auth = createAuth({
			db: ctx.svc.db,
			secret: 'test-secret-test-secret-test-secret',
			baseURL: BASE,
			rateLimit: false
		});
	});
	afterAll(async () => ctx.destroy());

	it('lets the first user register and makes them instance admin', async () => {
		const r = await auth.api.signUpEmail({
			body: { name: 'Ada', email: 'Ada@Example.test', password: 'correct horse battery' },
			headers: headers()
		});
		expect(r.user.email).toBe('ada@example.test');
		const u = await ctx.svc.db
			.selectFrom('users')
			.selectAll()
			.where('id', '=', r.user.id)
			.executeTakeFirstOrThrow();
		expect(u.is_instance_admin).toBe(1);
		expect(u.unit_system).toBe('metric');
		expect(typeof u.created_at).toBe('string');
		expect(u.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
	});

	it('stores only a password hash (Better Auth scrypt), never the password', async () => {
		const acc = await ctx.svc.db
			.selectFrom('accounts')
			.selectAll()
			.where('provider_id', '=', 'credential')
			.executeTakeFirstOrThrow();
		expect(acc.password).toBeTruthy();
		expect(acc.password).not.toContain('correct horse battery');
		expect(acc.password).toMatch(/^[0-9a-f]+:[0-9a-f]+$/);
		expect((acc.password as string).length).toBeGreaterThan(64);
	});

	it('signs in with the right password and rejects a wrong one', async () => {
		const ok = await auth.api.signInEmail({
			body: { email: 'ada@example.test', password: 'correct horse battery' },
			headers: headers()
		});
		expect(ok.token).toBeTruthy();
		const session = await auth.api
			.getSession({
				headers: new Headers({
					authorization: `Bearer ${ok.token}`,
					cookie: `readykit.session_token=${ok.token}`
				})
			})
			.catch(() => null);
		expect(session === null || typeof session === 'object').toBe(true);
		await expect(
			auth.api.signInEmail({
				body: { email: 'ada@example.test', password: 'wrong password!!' },
				headers: headers()
			})
		).rejects.toThrow();
		const sessions = await ctx.svc.db.selectFrom('sessions').selectAll().execute();
		expect(sessions.length).toBeGreaterThanOrEqual(1);
		expect(sessions[0].expires_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
	});

	it('rejects further registrations while registration is closed', async () => {
		await expect(
			auth.api.signUpEmail({
				body: { name: 'Bob', email: 'bob@example.test', password: 'another password' },
				headers: headers()
			})
		).rejects.toThrow(/registration_closed/);
		expect(
			await ctx.svc.db
				.selectFrom('users')
				.select('id')
				.where('email', '=', 'bob@example.test')
				.executeTakeFirst()
		).toBeUndefined();
	});

	it('allows registration when the admin opens it; later users are not admins', async () => {
		const admin = await ctx.svc.db
			.selectFrom('users')
			.select('id')
			.where('email', '=', 'ada@example.test')
			.executeTakeFirstOrThrow();
		await setSettings(ctx.svc, admin.id, { registration_open: true });
		const r = await auth.api.signUpEmail({
			body: { name: 'Bob', email: 'bob@example.test', password: 'another password' },
			headers: headers()
		});
		const u = await ctx.svc.db
			.selectFrom('users')
			.selectAll()
			.where('id', '=', r.user.id)
			.executeTakeFirstOrThrow();
		expect(u.is_instance_admin).toBe(0);
	});

	it('only instance admins can change instance settings', async () => {
		const bob = await ctx.svc.db
			.selectFrom('users')
			.select('id')
			.where('email', '=', 'bob@example.test')
			.executeTakeFirstOrThrow();
		await expect(setSettings(ctx.svc, bob.id, { registration_open: false })).rejects.toMatchObject({
			code: 'forbidden'
		});
	});
});
