/** v0.2 integrations through the UI: API tokens + REST API, the calendar feed, notifiers. */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createCollection, expect, go, signUp, test } from './fixtures';

async function newToken(
	page: import('@playwright/test').Page,
	collection: string,
	name: string,
	scope: 'Read only' | 'Read and write'
) {
	await go(page, '/settings');
	await page.getByLabel('Collection', { exact: true }).selectOption({ label: collection });
	await page.locator('#t-name').fill(name);
	await page.getByLabel('Access').selectOption({ label: scope });
	await page.getByRole('button', { name: 'Create token' }).click();
	const t = await page.getByTestId('new-token').inputValue();
	expect(t).toMatch(/^rk_/);
	return t;
}

test('API tokens: read vs write scope, revocation; the OpenAPI document is public', async ({
	page,
	request
}) => {
	await signUp(page);
	const cid = await createCollection(page, 'API home');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Water jugs');
	await page.getByLabel('Quantity').fill('4');
	await page.getByLabel('Consumable').check();
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Water jugs');
	const itemId = page.url().split('/items/')[1];

	const read = await newToken(page, 'API home', 'dashboard', 'Read only');
	await expect(page.getByTestId('tokens')).toContainText('dashboard');
	const auth = (t: string) => ({ authorization: `Bearer ${t}` });

	const me = await request.get('/api/v1/me', { headers: auth(read) });
	expect(me.status()).toBe(200);
	expect(await me.json()).toMatchObject({
		collection: { id: cid, name: 'API home' },
		scope: 'read'
	});
	const items = (await (await request.get('/api/v1/items', { headers: auth(read) })).json()) as {
		items: { id: string; name: string }[];
	};
	expect(items.items.map((i) => i.name)).toEqual(['Water jugs']);
	const stats = await request.get('/api/v1/stats?include=counts', { headers: auth(read) });
	expect(stats.status()).toBe(200);
	expect(await stats.json()).toMatchObject({ days: 30, counts: { items: 1 } });
	const use = (t: string) =>
		request.post(`/api/v1/items/${itemId}/use`, {
			headers: auth(t),
			data: { reason: 'trip', quantity: 1 }
		});
	expect((await use(read)).status()).toBe(403);

	const write = await newToken(page, 'API home', 'assistant', 'Read and write');
	const used = await use(write);
	expect(used.status()).toBe(201);
	await go(page, `/c/${cid}/items/${itemId}`);
	await expect(page.getByTestId('item-qty')).toHaveText('3 ea');
	const bad = await request.post(`/api/v1/items/${itemId}/use`, {
		headers: auth(write),
		data: { reason: 'nope' }
	});
	expect(bad.status()).toBe(400);
	expect(await bad.json()).toMatchObject({ error: 'validation', issues: expect.any(Array) });

	// no token, or only the session cookie: 401 with a Bearer challenge
	const anon = await request.get('/api/v1/items');
	expect(anon.status()).toBe(401);
	expect(anon.headers()['www-authenticate']).toContain('Bearer');
	expect((await page.request.get('/api/v1/items')).status()).toBe(401);

	// revoke
	await go(page, '/settings');
	await page.getByRole('button', { name: 'Revoke token dashboard' }).click();
	await expect(page.getByTestId('tokens')).not.toContainText('dashboard');
	expect((await request.get('/api/v1/me', { headers: auth(read) })).status()).toBe(401);

	const doc = await request.get('/api/v1/openapi.json');
	expect(doc.status()).toBe(200);
	expect(((await doc.json()) as { openapi: string }).openapi).toBe('3.1.0');
});

test('calendar feed: a private .ics link that can be replaced', async ({ page, request }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Cal home');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Smoke alarm');
	await page.getByRole('button', { name: 'Save' }).click();
	await page.getByText('Add inspection point', { exact: true }).first().click();
	const pointForm = page.locator('form[action="?/addPoint"]');
	await pointForm.getByLabel('Name').fill('Press test');
	await pointForm.getByRole('button', { name: 'Add inspection point' }).click();
	await expect(page.getByTestId('points')).toContainText('Press test');

	await go(page, '/settings');
	await page
		.getByTestId('calendars')
		.locator('li', { hasText: 'Cal home' })
		.getByRole('button', { name: 'Create calendar link' })
		.click();
	const url = await page.getByTestId('calendar-url').inputValue();
	expect(url).toMatch(/\/ical\/rk_[\w-]+\.ics$/);
	const feed = await request.get(new URL(url).pathname);
	expect(feed.status()).toBe(200);
	expect(feed.headers()['content-type']).toContain('text/calendar');
	const ics = await feed.text();
	expect(ics).toContain('BEGIN:VCALENDAR');
	expect(ics).toContain('SUMMARY:Inspect: Press test — Smoke alarm');

	await page.getByRole('button', { name: 'Make a new link' }).click();
	await expect(page.getByTestId('calendar-url')).not.toHaveValue(url);
	const second = await page.getByTestId('calendar-url').inputValue();
	expect((await request.get(new URL(url).pathname)).status()).toBe(404);
	expect((await request.get(new URL(second).pathname)).status()).toBe(200);
	await page.reload();
	await page.getByRole('button', { name: 'Turn off' }).click();
	await expect(page.getByRole('button', { name: 'Create calendar link' })).toBeVisible();
	expect((await request.get(new URL(second).pathname)).status()).toBe(404);
});

test('notifiers: add a webhook, send a test to a local receiver, see failures', async ({
	page
}) => {
	const received: { headers: http.IncomingHttpHeaders; body: string }[] = [];
	let status = 200;
	const server = http.createServer((req, res) => {
		let body = '';
		req.on('data', (c: Buffer) => (body += c.toString()));
		req.on('end', () => {
			received.push({ headers: req.headers, body });
			res.statusCode = status;
			res.end();
		});
	});
	await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
	const port = (server.address() as AddressInfo).port;
	try {
		await signUp(page);
		const cid = await createCollection(page, 'Notify home');
		await go(page, `/c/${cid}/settings`);
		await page.getByLabel('Type').selectOption({ label: 'Webhook (JSON)' });
		await page.locator('#n-name').fill('Receiver');
		await page.getByLabel(/^URL/).fill(`http://127.0.0.1:${port}/hook`);
		await page.getByLabel(/^Signing secret/).fill('s3cret');
		await page.getByRole('button', { name: 'Add notifier' }).click();
		const list = page.getByTestId('notifiers');
		await expect(list).toContainText('Receiver');
		await expect(list).not.toContainText('s3cret');

		await list.getByRole('button', { name: 'Send test' }).click();
		await expect(page.getByRole('status')).toContainText('Test sent.');
		expect(received).toHaveLength(1);
		expect(received[0].headers['x-readykit-signature']).toMatch(/^sha256=[0-9a-f]{64}$/);
		expect(JSON.parse(received[0].body)).toMatchObject({
			event: 'test',
			collection: { id: cid, name: 'Notify home' }
		});

		status = 500;
		await list.getByRole('button', { name: 'Send test' }).click();
		await expect(page.getByRole('alert')).toContainText('The test failed: HTTP 500');
		await expect(list).toContainText('Last attempt failed: HTTP 500');

		await list.getByRole('button', { name: 'Turn off' }).click();
		await expect(list).toContainText('Off');
		await list.getByRole('button', { name: 'Delete notifier Receiver' }).click();
		await expect(list).toContainText('No notifiers yet.');
	} finally {
		server.close();
	}
});

test('an account-wide key: list collections, then create, patch and trash an item by API', async ({
	page,
	request
}) => {
	await signUp(page);
	const home = await createCollection(page, 'Key home');
	const cabin = await createCollection(page, 'Key cabin');
	const key = await newToken(page, 'All my collections', 'everywhere', 'Read and write');
	await expect(page.getByTestId('tokens')).toContainText('All my collections');
	const auth = { authorization: `Bearer ${key}` };

	const cols = (await (await request.get('/api/v1/collections', { headers: auth })).json()) as {
		collections: { id: string }[];
	};
	expect(cols.collections.map((c) => c.id).sort()).toEqual([home, cabin].sort());
	// the older paths need a single-collection key
	expect((await request.get('/api/v1/items', { headers: auth })).status()).toBe(400);

	const created = await request.post(`/api/v1/collections/${cabin}/items`, {
		headers: auth,
		data: { name: 'Lantern', location: 'Porch / Hook', quantity: 2, create_missing: true }
	});
	expect(created.status()).toBe(201);
	const id = ((await created.json()) as { item: { id: string } }).item.id;
	const patched = await request.patch(`/api/v1/collections/${cabin}/items/${id}`, {
		headers: auth,
		data: { notes: 'needs a mantle' }
	});
	expect(await patched.json()).toMatchObject({ item: { quantity: 2, notes: 'needs a mantle' } });
	await go(page, `/c/${cabin}/items/${id}`);
	await expect(page.getByTestId('item-qty')).toHaveText('2 ea');
	await expect(page.getByRole('paragraph').filter({ hasText: 'needs a mantle' })).toBeVisible();

	const del = await request.delete(`/api/v1/collections/${cabin}/items/${id}`, { headers: auth });
	expect(del.status()).toBe(200);
	expect(
		(await request.get(`/api/v1/collections/${cabin}/items/${id}`, { headers: auth })).status()
	).toBe(404);
});
