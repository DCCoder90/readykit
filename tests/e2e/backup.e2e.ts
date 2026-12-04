/**
 * Backup → restore through the UI, across database engines: a backup downloaded from a server on
 * this project's database is restored into a fresh server on the OTHER engine. Both are private
 * servers, because a restore replaces everything on the instance.
 */
import type { ChildProcess } from 'node:child_process';
import { expect as baseExpect, type Browser } from '@playwright/test';
import { addLocation, createCollection, expect, go, signIn, signUp, test } from './fixtures';
import { startServer } from './server';

async function open(browser: Browser, port: number) {
	const context = await browser.newContext({ baseURL: `http://localhost:${port}` });
	return { context, page: await context.newPage() };
}

test('a backup restores into a fresh instance on the other database, then replaces with confirmation', async ({
	browser,
	dbKind
}) => {
	test.setTimeout(180_000);
	const other = dbKind === 'sqlite' ? 'postgres' : 'sqlite';
	const [portA, portB] = dbKind === 'sqlite' ? [4183, 4184] : [4185, 4186];
	const servers: ChildProcess[] = [];
	try {
		servers.push(await startServer(dbKind, portA));
		servers.push(await startServer(other, portB));

		// ---- instance A: the first account is the admin; add data and a file, download a backup
		const a = await open(browser, portA);
		const owner = await signUp(a.page, 'Original Owner');
		const cid = await createCollection(a.page, 'Lake house');
		await addLocation(a.page, cid, 'Boathouse');
		await a.page.getByLabel('Add photos or files').setInputFiles({
			name: 'dock-notes.txt',
			mimeType: 'text/plain',
			buffer: Buffer.from('check the dock lines')
		});
		await expect(a.page.getByRole('link', { name: 'dock-notes.txt' })).toBeVisible();
		await go(a.page, `/c/${cid}/items/new`);
		await a.page.getByLabel('Name').fill('Life jackets');
		await a.page.getByLabel('Quantity').fill('6');
		await a.page.getByRole('button', { name: 'Save' }).click();
		await expect(a.page.getByRole('heading', { level: 1 })).toHaveText('Life jackets');

		await go(a.page, '/admin');
		const [download] = await Promise.all([
			a.page.waitForEvent('download'),
			a.page.getByRole('link', { name: 'Download a backup' }).click()
		]);
		baseExpect(download.suggestedFilename()).toMatch(/^readykit-.*\.readykit\.tar\.gz$/);
		const file = await download.path();

		// ---- instance B (other engine): a new admin restores into the empty instance
		const b = await open(browser, portB);
		await signUp(b.page, 'New Admin');
		await go(b.page, '/admin/restore');
		await b.page.getByLabel('Backup file').setInputFiles(file);
		await b.page.getByRole('button', { name: 'Check backup' }).click();
		const summary = b.page.getByTestId('restore-summary');
		await expect(summary).toContainText('Lake house');
		await expect(summary).toContainText('Files');
		await expect(b.page.getByText('This instance has no collections yet')).toBeVisible();
		await b.page.getByRole('button', { name: 'Restore', exact: true }).click();

		// everyone is signed out; the backup's accounts sign in
		await expect(b.page).toHaveURL(/\/login\?restored=1$/);
		await expect(b.page.getByRole('status')).toContainText('The backup was restored');
		await signIn(b.page, owner);
		await go(b.page, `/c/${cid}/items`);
		await expect(b.page.getByRole('link', { name: 'Life jackets' })).toBeVisible();
		await go(b.page, `/c/${cid}/items?q=jackets`);
		await expect(b.page.getByRole('link', { name: 'Life jackets' })).toBeVisible();
		await go(b.page, `/c/${cid}/locations`);
		await b.page.getByRole('link', { name: 'Boathouse' }).click();
		const href = (await b.page
			.getByRole('link', { name: 'dock-notes.txt' })
			.getAttribute('href')) as string;
		const r = await b.page.request.get(href);
		baseExpect(await r.text()).toBe('check the dock lines');

		// ---- B now has data: restoring again needs the typed confirmation
		await go(b.page, '/admin/restore');
		await b.page.getByLabel('Backup file').setInputFiles(file);
		await b.page.getByRole('button', { name: 'Check backup' }).click();
		await expect(b.page.getByText('Restoring deletes ALL of it')).toBeVisible();
		const replace = b.page.getByRole('button', { name: 'Delete everything and restore' });
		await expect(replace).toBeDisabled();
		await b.page.getByLabel('Type REPLACE to confirm').fill('replace');
		await expect(replace).toBeDisabled();
		await b.page.getByLabel('Type REPLACE to confirm').fill('REPLACE');
		await replace.click();
		await expect(b.page).toHaveURL(/\/login\?restored=1$/);
		await signIn(b.page, owner);
		await go(b.page, `/c/${cid}/items`);
		await expect(b.page.getByRole('link', { name: 'Life jackets' })).toBeVisible();

		// a file that is not a backup is refused with a message, nothing staged
		await go(b.page, '/admin/restore');
		await b.page.getByLabel('Backup file').setInputFiles({
			name: 'x.tar.gz',
			mimeType: 'application/gzip',
			buffer: Buffer.from('nope')
		});
		await b.page.getByRole('button', { name: 'Check backup' }).click();
		await expect(b.page.getByRole('alert')).toContainText("That isn't a valid readykit backup.");
		await a.context.close();
		await b.context.close();
	} finally {
		for (const s of servers) s.kill();
	}
});

test('only the instance admin can download or restore backups', async ({ page }) => {
	await signUp(page, 'Not Admin');
	const backup = await page.request.get('/admin/backup');
	expect(backup.status()).toBe(403);
	const restore = await page.request.get('/admin/restore');
	expect(restore.status()).toBe(403);
	const upload = await page.request.post('/admin/restore/upload', {
		headers: { 'content-type': 'application/gzip' },
		data: Buffer.from('x')
	});
	expect(upload.status()).toBe(403);
	await page.context().clearCookies();
	expect((await page.request.get('/admin/backup', { maxRedirects: 0 })).status()).toBe(303);
});
