/**
 * PWA read-only offline mode (PLAN › Offline; PLAN › Verification: "kill the server and confirm the
 * installed PWA still browses"). The first test runs its own server so it can kill it.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { devices, type Page } from '@playwright/test';
import { addLocation, createCollection, expect, go, signUp, test, type DbKind } from './fixtures';

async function startServer(db: DbKind, port: number): Promise<ChildProcess> {
	const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rk-offline-'));
	const env: Record<string, string | undefined> = {
		...process.env,
		PORT: String(port),
		HOST: '127.0.0.1',
		APP_URL: `http://localhost:${port}`,
		DATA_DIR: dataDir,
		AUTH_SECRET: randomBytes(32).toString('base64url'),
		SCHEDULER_ENABLED: 'false'
	};
	if (db === 'postgres') {
		const name = `rk_e2e_offline_${port}`;
		const c = new pg.Client({
			connectionString: 'postgres://readykit:readykit@127.0.0.1:55432/readykit'
		});
		await c.connect();
		await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
		await c.query(`CREATE DATABASE ${name}`);
		await c.end();
		env.DATABASE_URL = `postgres://readykit:readykit@127.0.0.1:55432/${name}`;
	}
	const child = spawn(process.execPath, ['server.js'], { env, stdio: 'ignore' });
	for (let i = 0; i < 100; i++) {
		const ok = await fetch(`http://127.0.0.1:${port}/healthz`)
			.then((r) => r.ok)
			.catch(() => false);
		if (ok) return child;
		await new Promise((r) => setTimeout(r, 200));
	}
	child.kill();
	throw new Error('offline test server did not start');
}

/** Waits until the service worker controls the page and the snapshot of the current page load is stored. */
async function waitForOfflineCopy(page: Page) {
	await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, {
		timeout: 20_000
	});
	await expect(page.locator('html')).toHaveAttribute('data-snapshot', 'ok', { timeout: 20_000 });
}

async function newItem(
	page: Page,
	url: string,
	name: string,
	fill: (p: Page) => Promise<void> = async () => {}
) {
	await go(page, url);
	await page.getByLabel('Name').fill(name);
	await fill(page);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
	return page.url().split('/items/')[1];
}

test('the installed app keeps browsing read-only when the server is gone', async ({
	browser,
	dbKind
}) => {
	test.setTimeout(120_000);
	const port = dbKind === 'sqlite' ? 4181 : 4182;
	const server = await startServer(dbKind, port);
	const context = await browser.newContext({
		...devices['Pixel 7'],
		baseURL: `http://localhost:${port}`
	});
	const page = await context.newPage();
	try {
		await signUp(page, 'Offline Owner');
		const cid = await createCollection(page, 'Cabin');
		const pantry = await addLocation(page, cid, 'Pantry');

		await go(page, `/c/${cid}/templates/new`);
		await page.getByLabel('Name', { exact: true }).fill('Go bag');
		const line = page.getByTestId('template-line').first();
		await line.getByLabel('Line').fill('Water');
		await line.getByLabel('Required').fill('2');
		await line.getByLabel('Name contains').fill('water');
		await page.getByRole('button', { name: 'Save' }).click();
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Go bag');

		const kit = await newItem(page, `/c/${cid}/items/new?location=${pantry}`, 'Bag', async (p) => {
			await p.getByLabel('This is a kit (holds other items)').check();
			await p.getByLabel('Kit template').selectOption({ label: 'Go bag' });
		});
		await page.getByText('Add inspection point', { exact: true }).first().click();
		const pointForm = page.locator('form[action="?/addPoint"]');
		await pointForm.getByLabel('Name').fill('Check zippers');
		await pointForm.getByLabel(/^Checklist/).fill('- open every pocket\n- test zippers');
		await pointForm.getByRole('button', { name: 'Add inspection point' }).click();
		await expect(page.getByTestId('points')).toContainText('Check zippers');

		const water = await newItem(
			page,
			`/c/${cid}/items/new?kit=${kit}`,
			'Water pouch',
			async (p) => {
				await p.getByLabel('Inside a kit').check();
				await p.getByLabel('Kit', { exact: true }).selectOption(kit);
				await p.getByLabel('Notes').fill('Datrex 125 mL');
				await p.getByLabel('Batches (with expiry dates)').check();
			}
		);
		const batchForm = page.locator('form[action="?/addBatch"]');
		if (!(await batchForm.isVisible()))
			await page.getByText('Add batch', { exact: true }).first().click();
		await batchForm.getByLabel('Quantity').fill('1');
		await batchForm.getByLabel('Printed expiry').fill('2031-05-01');
		await batchForm.getByRole('button', { name: 'Add batch' }).click();
		await expect(page.getByTestId('batches')).toContainText('1 ea');

		const upload = page.locator(`#file-${water}`);
		await upload.setInputFiles({
			name: 'manual.txt',
			mimeType: 'text/plain',
			buffer: Buffer.from('how to use the pouch')
		});
		await expect(page.getByRole('link', { name: 'manual.txt' })).toBeVisible();
		await upload.setInputFiles({
			name: 'receipt.txt',
			mimeType: 'text/plain',
			buffer: Buffer.from('online only')
		});
		await expect(page.getByRole('link', { name: 'receipt.txt' })).toBeVisible();
		await page
			.locator('li', { hasText: 'manual.txt' })
			.getByRole('button', { name: 'Keep offline' })
			.click();
		await expect(page.locator('li', { hasText: 'manual.txt' })).toContainText('Offline');
		const files = await page
			.getByRole('link', { name: /\.txt$/ })
			.evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''));

		// a fresh load stores the snapshot (and the offline file) after the last change
		await go(page, `/c/${cid}`);
		await waitForOfflineCopy(page);

		server.kill();
		await expect
			.poll(() =>
				fetch(`http://127.0.0.1:${port}/healthz`)
					.then(() => 'up')
					.catch(() => 'down')
			)
			.toBe('down');

		// tapping a link in the page that was open when the server went away
		await page
			.getByRole('navigation', { name: 'Main' })
			.getByRole('link', { name: 'Items' })
			.click();
		await expect(page).toHaveURL(new RegExp(`/offline#/c/${cid}/items$`));
		await expect(page.getByTestId('offline-results')).toContainText('Water pouch');

		// any app URL falls back to the offline view of the same thing
		await page.goto(`/c/${cid}/items/${water}`);
		await expect(page).toHaveURL(new RegExp(`/offline#/c/${cid}/items/${water}$`));
		await expect(page.getByTestId('offline-banner')).toContainText('Offline — read only.');
		await expect(page.getByTestId('snapshot-age')).toContainText('Data as of');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Water pouch');
		await expect(page.getByText('Datrex 125 mL')).toBeVisible();
		await expect(page.getByTestId('offline-batches')).toContainText('Expires');
		await expect(page.getByText('Pantry › Bag')).toBeVisible();
		await expect(page.locator('form[method="post"]')).toHaveCount(0);
		await expect(page.getByTestId('offline-files')).toContainText('manual.txt');
		await expect(page.getByTestId('offline-files')).not.toContainText('receipt.txt');

		// the offline file is served from the cache; online-only files are not
		const manualUrl = files.find((f) => f.length) as string;
		const bodies = await page.evaluate(async (urls) => {
			const out: [number, string][] = [];
			for (const u of urls) {
				const r = await fetch(u);
				out.push([r.status, await r.text()]);
			}
			return out;
		}, files);
		expect(bodies).toContainEqual([200, 'how to use the pouch']);
		expect(bodies).toContainEqual([503, 'offline']);
		expect(manualUrl).toMatch(new RegExp(`^/c/${cid}/files/`));

		// kit checklist and inspection checklist
		await page.goto(`/c/${cid}/items/${kit}`);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bag');
		await expect(page.getByTestId('offline-kit-lines')).toContainText('✗ Water');
		await expect(page.getByTestId('offline-kit-lines')).toContainText('1 / 2');
		await expect(page.getByTestId('offline-point')).toContainText('test zippers');

		// browse by location, then search
		await page.getByRole('link', { name: 'Locations' }).click();
		await page.getByRole('link', { name: 'Pantry' }).click();
		await expect(page.getByTestId('offline-contents')).toContainText('Bag');
		await page.getByLabel('Search').fill('datrex');
		await page.getByRole('button', { name: 'Search' }).click();
		await expect(page.getByTestId('offline-results')).toContainText('Water pouch');
		await expect(page.getByTestId('offline-results').locator('li')).toHaveCount(1);

		// the home-screen start URL opens the offline overview
		await page.goto('/');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cabin');
		await expect(page.getByTestId('offline-storage')).toContainText('1 offline files');
	} finally {
		server.kill();
		await context.close();
	}
});

test('while the browser is offline, edit controls are disabled with a banner', async ({
	page,
	context
}) => {
	await signUp(page);
	const cid = await createCollection(page, 'Banner');
	await go(page, `/c/${cid}/items/new`);
	const save = page.getByRole('button', { name: 'Save' });
	await expect(save).toBeEnabled();
	await context.setOffline(true);
	await expect(page.getByTestId('offline-banner')).toContainText('Offline — read only.');
	await expect(save).toBeDisabled();
	await expect(page.getByLabel('Name')).toBeDisabled();
	await context.setOffline(false);
	await expect(page.getByTestId('offline-banner')).toHaveCount(0);
	await expect(save).toBeEnabled();
});

test('signing out removes the offline copy from the device', async ({ page }) => {
	await signUp(page, 'Leaver');
	await createCollection(page, 'Private');
	await expect(page.locator('html')).toHaveAttribute('data-snapshot', 'ok', { timeout: 20_000 });
	const stored = () =>
		page.evaluate(
			() =>
				new Promise<boolean>((resolve) => {
					const req = indexedDB.open('readykit-offline');
					req.onsuccess = () => {
						const db = req.result;
						if (!db.objectStoreNames.contains('snapshot')) return resolve(false);
						const get = db.transaction('snapshot').objectStore('snapshot').get('current');
						get.onsuccess = () => resolve(get.result !== undefined);
						get.onerror = () => resolve(false);
					};
					req.onerror = () => resolve(false);
				})
		);
	expect(await stored()).toBe(true);
	await go(page, page.url() + '/more');
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL(/\/login/);
	await expect(page.locator('html')).toHaveAttribute('data-snapshot', 'signed-out');
	expect(await stored()).toBe(false);
	expect(await page.evaluate(() => caches.has('readykit-files'))).toBe(false);
});
