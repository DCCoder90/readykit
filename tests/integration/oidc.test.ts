/**
 * OIDC sign-in against a local mock provider (oauth2-mock-server: discovery, JWKS-signed ID tokens,
 * nonce and PKCE checks). The whole browser round trip is driven through Better Auth's handler.
 */
import { OAuth2Server } from 'oauth2-mock-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAuth, type Auth } from '#lib/server/auth/auth.ts';
import {
	CLAIM_REJECTED,
	claimMatches,
	oidcRedirectUri,
	type OidcConfig
} from '#lib/server/auth/oidc.ts';
import { setSettings } from '#lib/server/services/instance.ts';
import { createTestCtx, type TestCtx } from '../helpers/svc.ts';

const BASE = 'http://localhost:3000';

/** A tiny cookie jar for one "browser". */
class Jar {
	private cookies = new Map<string, string>();
	take(res: Response) {
		for (const c of res.headers.getSetCookie()) {
			const [pair] = c.split(';');
			const i = pair.indexOf('=');
			const name = pair.slice(0, i);
			const value = pair.slice(i + 1);
			if (value === '' || /max-age=0/i.test(c)) this.cookies.delete(name);
			else this.cookies.set(name, value);
		}
	}
	header() {
		return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
	}
	has(prefix: string) {
		return [...this.cookies.keys()].some((k) => k.includes(prefix));
	}
}

describe('OIDC sign-in (local mock provider)', () => {
	let provider: OAuth2Server;
	let claims: Record<string, unknown>;
	let ctx: TestCtx;

	beforeAll(async () => {
		provider = new OAuth2Server();
		await provider.issuer.keys.generate('RS256');
		await provider.start(0, '127.0.0.1');
		provider.service.on('beforeTokenSigning', (token: { payload: Record<string, unknown> }) => {
			Object.assign(token.payload, claims);
		});
	});
	afterAll(async () => provider.stop());
	beforeEach(async () => {
		claims = {
			sub: 'user-1',
			email: 'ada@example.test',
			email_verified: true,
			name: 'Ada Lovelace',
			groups: ['readykit', 'family']
		};
		ctx = await createTestCtx();
	});

	const config = (over: Partial<OidcConfig> = {}): OidcConfig => ({
		issuer: String(provider.issuer.url),
		clientId: 'readykit-test',
		clientSecret: 'mock-secret',
		scopes: ['openid', 'profile', 'email'],
		providerName: 'Mock SSO',
		requiredClaim: undefined,
		requiredValue: undefined,
		autoRegister: true,
		disableLocalLogin: false,
		...over
	});
	const makeAuth = (oidc: OidcConfig) =>
		createAuth({
			db: ctx.svc.db,
			secret: 'test-secret-test-secret-test-secret',
			baseURL: BASE,
			rateLimit: false,
			oidc
		});

	/** start → provider authorize → callback. Returns where the browser ends up. */
	async function signIn(auth: Auth, jar = new Jar(), link = false) {
		const start = await auth.handler(
			new Request(`${BASE}/api/auth/${link ? 'link-social' : 'sign-in/social'}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json', origin: BASE, cookie: jar.header() },
				body: JSON.stringify({
					provider: 'oidc',
					callbackURL: '/after',
					errorCallbackURL: '/login',
					disableRedirect: true
				})
			})
		);
		expect(start.status).toBe(200);
		jar.take(start);
		const { url } = (await start.json()) as { url: string };
		const authorize = new URL(url);
		expect(authorize.searchParams.get('code_challenge_method')).toBe('S256');
		expect(authorize.searchParams.get('nonce')).toBeTruthy();
		expect(authorize.searchParams.get('redirect_uri')).toBe(oidcRedirectUri(BASE));
		const atProvider = await fetch(authorize, { redirect: 'manual' });
		expect(atProvider.status).toBe(302);
		const back = atProvider.headers.get('location') ?? '';
		expect(back.startsWith(`${BASE}/api/auth/callback/oidc`)).toBe(true);
		const cb = await auth.handler(new Request(back, { headers: { cookie: jar.header() } }));
		jar.take(cb);
		const location = cb.headers.get('location') ?? '';
		return { status: cb.status, location, jar };
	}

	it('signs a new person in, creates the account, and the first one becomes admin', async () => {
		try {
			const r = await signIn(makeAuth(config()));
			expect(r.status).toBe(302);
			expect(r.location).toBe('/after');
			expect(r.jar.has('session_token')).toBe(true);
			const u = await ctx.svc.db
				.selectFrom('users')
				.selectAll()
				.where('email', '=', 'ada@example.test')
				.executeTakeFirstOrThrow();
			expect(u.name).toBe('Ada Lovelace');
			expect(u.is_instance_admin).toBe(1);
			const acc = await ctx.svc.db
				.selectFrom('accounts')
				.selectAll()
				.where('user_id', '=', u.id)
				.executeTakeFirstOrThrow();
			expect(acc.provider_id).toBe('oidc');
			expect(acc.account_id).toBe('user-1');
			// signing in again reuses the account
			expect((await signIn(makeAuth(config()))).location).toBe('/after');
			expect(
				await ctx.svc.db
					.selectFrom('users')
					.select('id')
					.execute()
					.then((x) => x.length)
			).toBe(1);
		} finally {
			await ctx.destroy();
		}
	});

	it('the required claim gates every sign-in, not just the first', async () => {
		try {
			const gated = config({ requiredClaim: 'groups', requiredValue: 'readykit' });
			expect((await signIn(makeAuth(gated))).location).toBe('/after');
			claims.groups = ['family'];
			const denied = await signIn(makeAuth(gated));
			expect(denied.location).toBe(
				`/login?error=${CLAIM_REJECTED}&error_description=${encodeURIComponent('your account at the sign-in provider is not allowed to use readykit').replace(/%20/g, '+')}`
			);
			expect(denied.jar.has('session_token')).toBe(false);
			claims = { ...claims, sub: 'user-2', email: 'bob@example.test', groups: [] };
			const newcomer = await signIn(makeAuth(gated));
			expect(newcomer.location).toContain(`error=${CLAIM_REJECTED}`);
			expect(
				await ctx.svc.db
					.selectFrom('users')
					.select('id')
					.where('email', '=', 'bob@example.test')
					.executeTakeFirst()
			).toBeUndefined();
		} finally {
			await ctx.destroy();
		}
	});

	it('auto-registration ignores closed local registration; without it only known people get in', async () => {
		try {
			// an existing local admin, and registration closed
			const local = makeAuth(config({ autoRegister: false }));
			const admin0 = await local.api.signUpEmail({
				body: { name: 'Admin', email: 'admin@example.test', password: 'correct horse battery' },
				headers: new Headers({ origin: BASE })
			});
			await setSettings(ctx.svc, admin0.user.id, { registration_open: false });

			const noAuto = await signIn(local);
			expect(noAuto.location).toMatch(/^\/login\?error=signup_disabled/);

			const auto = await signIn(makeAuth(config({ autoRegister: true })));
			expect(auto.location).toBe('/after');

			// a provider identity is never linked implicitly to a local account (its email was never
			// verified, so whoever registered it may not own the address) ...
			claims = { ...claims, sub: 'admin-sub', email: 'admin@example.test', name: 'Admin' };
			expect((await signIn(local)).location).toBe('/login?error=account_not_linked');
			// ... but the signed-in owner of the local account can connect it explicitly
			const jar = new Jar();
			const pw = await local.handler(
				new Request(`${BASE}/api/auth/sign-in/email`, {
					method: 'POST',
					headers: { 'content-type': 'application/json', origin: BASE },
					body: JSON.stringify({ email: 'admin@example.test', password: 'correct horse battery' })
				})
			);
			expect(pw.status).toBe(200);
			jar.take(pw);
			expect((await signIn(local, jar, true)).location).toBe('/after');
			expect((await signIn(local)).location).toBe('/after');
			const admin = await ctx.svc.db
				.selectFrom('users')
				.select('id')
				.where('email', '=', 'admin@example.test')
				.executeTakeFirstOrThrow();
			const providers = await ctx.svc.db
				.selectFrom('accounts')
				.select('provider_id')
				.where('user_id', '=', admin.id)
				.orderBy('provider_id')
				.execute();
			expect(providers.map((p) => p.provider_id)).toEqual(['credential', 'oidc']);
		} finally {
			await ctx.destroy();
		}
	});

	it('an unverified email is not linked to an existing local account', async () => {
		try {
			const auth = makeAuth(config());
			await auth.api.signUpEmail({
				body: { name: 'Cy', email: 'cy@example.test', password: 'correct horse battery' },
				headers: new Headers({ origin: BASE })
			});
			claims = { ...claims, sub: 'cy-sub', email: 'cy@example.test', email_verified: false };
			const r = await signIn(auth);
			expect(r.location).toMatch(/^\/login\?error=/);
			expect(r.jar.has('session_token')).toBe(false);
		} finally {
			await ctx.destroy();
		}
	});

	it('a tampered callback (unknown state) gets no session', async () => {
		try {
			const auth = makeAuth(config());
			const cb = await auth.handler(
				new Request(`${BASE}/api/auth/callback/oidc?code=nope&state=forged`)
			);
			expect(cb.status).toBe(302);
			expect(cb.headers.get('location')).toMatch(/error=/);
			expect(cb.headers.getSetCookie().some((c) => c.includes('session_token='))).toBe(false);
		} finally {
			await ctx.destroy();
		}
	});

	it('with local login disabled the password endpoints are gone', async () => {
		try {
			const auth = makeAuth(config({ disableLocalLogin: true }));
			for (const path of ['/sign-up/email', '/sign-in/email']) {
				const r = await auth.handler(
					new Request(`${BASE}/api/auth${path}`, {
						method: 'POST',
						headers: { 'content-type': 'application/json', origin: BASE },
						body: JSON.stringify({ name: 'X', email: 'x@example.test', password: 'long enough pw' })
					})
				);
				expect(r.status).toBe(404);
			}
			// OIDC still works, and the first OIDC account becomes the admin
			expect((await signIn(auth)).location).toBe('/after');
			const u = await ctx.svc.db.selectFrom('users').selectAll().executeTakeFirstOrThrow();
			expect(u.is_instance_admin).toBe(1);
		} finally {
			await ctx.destroy();
		}
	});
});

describe('claimMatches', () => {
	it('matches lists, strings, separated strings, booleans and numbers by exact name', () => {
		expect(claimMatches({ groups: ['a', 'readykit'] }, 'groups', 'readykit')).toBe(true);
		expect(claimMatches({ groups: ['readykit-admins'] }, 'groups', 'readykit')).toBe(false);
		expect(claimMatches({ role: 'readykit' }, 'role', 'readykit')).toBe(true);
		expect(claimMatches({ roles: 'a readykit,b' }, 'roles', 'readykit')).toBe(true);
		expect(claimMatches({ ok: true }, 'ok', 'true')).toBe(true);
		expect(claimMatches({ level: 3 }, 'level', '3')).toBe(true);
		expect(claimMatches({ 'https://x.test/groups': ['r'] }, 'https://x.test/groups', 'r')).toBe(
			true
		);
		expect(claimMatches({ nested: { groups: ['r'] } }, 'nested.groups', 'r')).toBe(false);
		expect(claimMatches({ groups: [{ name: 'r' }] }, 'groups', 'r')).toBe(false);
		expect(claimMatches(undefined, 'groups', 'r')).toBe(false);
	});
});
