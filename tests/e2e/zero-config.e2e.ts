/**
 * `docker run -v data:/data readykit` with no configuration at all must work: no APP_URL, no
 * ORIGIN, plain HTTP, reached by whatever host name the browser uses (D-90).
 */
import type { ChildProcess } from 'node:child_process';
import { expect, PASSWORD, ready, test, uniqueEmail } from './fixtures';
import { startServer } from './server';

test('no APP_URL: register, sign out, sign in and post forms over plain HTTP', async ({
	page,
	dbKind
}) => {
	// (4190 is on the fetch "bad ports" list)
	const port = dbKind === 'sqlite' ? 4191 : 4192;
	let server: ChildProcess | undefined;
	try {
		server = await startServer(dbKind, port, { APP_URL: undefined, ORIGIN: undefined });
		// 127.0.0.1, while readykit's own fallback base URL says localhost
		const app = `http://127.0.0.1:${port}`;
		const email = uniqueEmail('zero');
		await page.goto(`${app}/register`);
		await ready(page);
		await page.getByLabel('Name').fill('Zero Config');
		await page.getByLabel('Email').fill(email);
		await page.getByLabel('Password').fill(PASSWORD);
		await page.getByRole('button', { name: 'Create account' }).click();
		await expect(page).toHaveURL(/\/collections\/new$/);
		await ready(page);
		await page.getByLabel('Name').fill('Zero home');
		await page.getByRole('button', { name: 'Create collection' }).click();
		await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/);

		await page.context().clearCookies();
		await page.goto(`${app}/login`);
		await ready(page);
		await page.getByLabel('Email').fill(email);
		await page.getByLabel('Password').fill(PASSWORD);
		await page.getByRole('button', { name: 'Sign in' }).click();
		await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/);

		// the CSRF check still refuses a cross-site form post
		const r = await page.request.post(`${app}/login`, {
			headers: {
				origin: 'http://evil.example.test',
				'content-type': 'application/x-www-form-urlencoded'
			},
			data: `email=${encodeURIComponent(email)}&password=${PASSWORD}`
		});
		expect(r.status()).toBe(403);
	} finally {
		server?.kill();
	}
});
