/**
 * A server with OIDC (local mock provider) and Open Food Facts (local stub) configured: the first
 * person signs in with SSO and becomes admin, sees the status page, turns the product lookup on,
 * and scans an unknown product; someone without the required claim is turned away.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ChildProcess } from 'node:child_process';
import { OAuth2Server } from 'oauth2-mock-server';
import { expect, ready, test } from './fixtures';
import { startServer } from './server';

test('SSO sign-in, required claim, admin status, Open Food Facts lookup', async ({
	page,
	browser,
	dbKind
}) => {
	test.setTimeout(120_000);
	const port = dbKind === 'sqlite' ? 4187 : 4188;
	const app = `http://localhost:${port}`;
	let claims: Record<string, unknown> = {
		sub: 'sso-ada',
		email: 'ada.sso@example.test',
		email_verified: true,
		name: 'Ada SSO',
		groups: ['readykit']
	};
	const provider = new OAuth2Server();
	await provider.issuer.keys.generate('RS256');
	await provider.start(0, '127.0.0.1');
	provider.service.on('beforeTokenSigning', (token: { payload: Record<string, unknown> }) => {
		Object.assign(token.payload, claims);
	});
	const offHits: string[] = [];
	const off = http.createServer((req, res) => {
		offHits.push(req.url ?? '');
		res.setHeader('content-type', 'application/json');
		res.end(
			JSON.stringify({
				status: 1,
				product: { product_name: 'Organic black beans', brands: 'Acme', quantity: '425 g' }
			})
		);
	});
	await new Promise<void>((r) => off.listen(0, '127.0.0.1', r));
	let server: ChildProcess | undefined;
	try {
		server = await startServer(dbKind, port, {
			OIDC_ISSUER: String(provider.issuer.url),
			OIDC_CLIENT_ID: 'readykit-e2e',
			OIDC_CLIENT_SECRET: 'mock-secret',
			OIDC_PROVIDER_NAME: 'Mock SSO',
			OIDC_REQUIRED_CLAIM: 'groups',
			OIDC_REQUIRED_VALUE: 'readykit',
			OPEN_FOOD_FACTS_URL: `http://127.0.0.1:${(off.address() as AddressInfo).port}`
		});

		// the very first person comes in through SSO and becomes the admin (creating a local first
		// account is offered too)
		await page.goto(`${app}/login`);
		await ready(page);
		await expect(page.getByRole('link', { name: 'Create an account' })).toBeVisible();
		await page.getByRole('button', { name: 'Sign in with Mock SSO' }).click();
		await expect(page).toHaveURL(/\/collections\/new$/);

		await page.goto(`${app}/admin`);
		const status = page.getByTestId('admin-status');
		await expect(status).toContainText(`Mock SSO at ${String(provider.issuer.url)}`);
		await expect(status).toContainText(`${app}/api/auth/callback/oidc`);
		await expect(status).toContainText('Requires groups = readykit');
		await expect(status).toContainText('1 connected accounts');
		await expect(status).toContainText('OK');
		await page.getByLabel(/Open Food Facts/).check();
		await page.getByRole('button', { name: 'Save' }).click();
		await expect(page.getByRole('status')).toBeVisible();

		await page.goto(`${app}/settings`);
		await expect(page.getByTestId('sso')).toContainText('Your account is connected to Mock SSO');

		await page.goto(`${app}/collections/new`);
		await ready(page);
		await page.getByLabel('Name').fill('SSO home');
		await page.getByRole('button', { name: 'Create collection' }).click();
		await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/);
		const cid = page.url().split('/c/')[1];
		await page.goto(`${app}/c/${cid}/scan?code=4006381333931`);
		await expect(page.getByTestId('off-hint')).toContainText('Organic black beans');
		expect(offHits).toEqual([
			'/api/v2/product/4006381333931.json?fields=product_name%2Cbrands%2Cquantity'
		]);
		await page.getByRole('link', { name: 'Create an item with this code' }).click();
		await ready(page);
		await expect(page.getByLabel('Name')).toHaveValue('Organic black beans');
		await page.getByRole('button', { name: 'Save' }).click();
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Organic black beans');
		await expect(page.getByTestId('barcodes')).toContainText('4006381333931');

		// someone the provider knows, but without the group, gets no account and no session
		claims = { ...claims, sub: 'sso-eve', email: 'eve@example.test', name: 'Eve', groups: [] };
		const ctx = await browser.newContext();
		const eve = await ctx.newPage();
		try {
			await eve.goto(`${app}/login`);
			await ready(eve);
			await eve.getByRole('button', { name: 'Sign in with Mock SSO' }).click();
			await expect(eve).toHaveURL(/\/login\?error=oidc_claim_missing/);
			await expect(eve.getByRole('alert')).toContainText('not allowed to use readykit');
			await eve.goto(`${app}/settings`);
			await expect(eve).toHaveURL(/\/login/);
		} finally {
			await ctx.close();
		}
	} finally {
		server?.kill();
		off.close();
		await provider.stop();
	}
});
