/**
 * End-to-end smoke test of a running instance: collection, location, item with batches, kit from
 * a template, inspection, Use, group total, then backup and restore (replace) and a check that the
 * data came back.
 */
import type { Page } from '@playwright/test';
import { addLocation, createCollection, expect, go, signIn, signUp, test } from '../e2e/fixtures';

async function newItem(
	page: Page,
	cid: string,
	name: string,
	opts: { location?: string; kit?: string; quantity?: string; size?: [string, string] } = {}
): Promise<string> {
	const q = opts.kit ? `?kit=${opts.kit}` : opts.location ? `?location=${opts.location}` : '';
	await go(page, `/c/${cid}/items/new${q}`);
	await page.getByLabel('Name').fill(name);
	if (opts.kit) {
		await page.getByLabel('Inside a kit').check();
		await page.getByLabel('Kit', { exact: true }).selectOption(opts.kit);
	}
	if (opts.quantity) await page.getByLabel('Quantity').fill(opts.quantity);
	if (opts.size) {
		await page.getByLabel(/^Size of one/).fill(opts.size[0]);
		await page.getByLabel('Size unit').selectOption(opts.size[1]);
	}
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
	return page.url().split('/items/')[1];
}

test('container smoke: the core flows, then backup and restore', async ({ page }) => {
	const admin = await signUp(page, 'Smoke Admin');
	const cid = await createCollection(page, 'Smoke home');
	const pantry = await addLocation(page, cid, 'Pantry');

	// item with batches
	await go(page, `/c/${cid}/items/new?location=${pantry}`);
	await page.getByLabel('Name').fill('Rice');
	await page.getByLabel('Batches (with expiry dates)').check();
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rice');
	const rice = page.url().split('/items/')[1];
	for (const [qty, exp] of [
		['4', '2030-01-01'],
		['3', '2031-06-01']
	]) {
		const form = page.locator('form[action="?/addBatch"]');
		if (!(await form.isVisible()))
			await page.getByText('Add batch', { exact: true }).first().click();
		await form.getByLabel('Quantity').fill(qty);
		await form.getByLabel('Printed expiry').fill(exp);
		await form.getByRole('button', { name: 'Add batch' }).click();
		await expect(page.getByTestId('batches')).toContainText(`${qty} ea`);
	}
	await expect(page.getByTestId('item-qty')).toHaveText('7 ea');

	// Use: take 3 from the second batch
	await page.getByRole('link', { name: 'Use', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Use: Rice');
	await page.getByTestId('use-batches').getByLabel('Amount from this batch').nth(1).fill('3');
	await page.getByLabel('Reason').selectOption('trip');
	await page.getByRole('button', { name: 'Record use' }).click();
	await expect(page.getByRole('status')).toHaveText('Use recorded.');
	await expect(page.getByTestId('item-qty')).toHaveText('4 ea');

	// kit from a template
	await go(page, `/c/${cid}/templates/new`);
	await page.getByLabel('Name', { exact: true }).fill('Go bag');
	const line = page.getByTestId('template-line').nth(0);
	await line.getByLabel('Line').fill('Flashlight');
	await line.getByLabel('Required').fill('1');
	await line.getByLabel('Name contains').fill('flashlight');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Go bag');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Red backpack');
	await page.getByLabel('This is a kit (holds other items)').check();
	await page.getByLabel('Kit template').selectOption({ label: 'Go bag' });
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByTestId('kit-status')).toHaveText('Incomplete');
	const kit = page.url().split('/items/')[1];
	await newItem(page, cid, 'Small flashlight', { kit, quantity: '1' });
	await go(page, `/c/${cid}/items/${kit}`);
	await expect(page.getByTestId('kit-status')).toHaveText('OK');

	// inspection
	await newItem(page, cid, 'Smoke alarm', { location: pantry, quantity: '1' });
	await page.getByText('Add inspection point', { exact: true }).first().click();
	const pointForm = page.locator('form[action="?/addPoint"]');
	await pointForm.getByLabel('Name').fill('Press test');
	await pointForm.getByRole('button', { name: 'Add inspection point' }).click();
	await expect(page.getByTestId('points')).toContainText('Due today');
	await page.getByRole('link', { name: 'Inspect' }).click();
	await page.getByLabel('OK').check();
	await page.getByRole('button', { name: 'Save inspection' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspection saved');

	// group total
	await newItem(page, cid, 'Water bottles', {
		location: pantry,
		quantity: '24',
		size: ['0.5', 'L']
	});
	await go(page, `/c/${cid}/groups/new`);
	await page.getByLabel('Name', { exact: true }).fill('Drinking water');
	await page.getByLabel('Show totals in').selectOption('L');
	await page.getByRole('button', { name: 'Save' }).click();
	await page.getByLabel('Add to group').selectOption({ label: 'Water bottles' });
	await page.getByRole('button', { name: 'Add to group' }).click();
	await expect(page.getByTestId('group-total')).toHaveText('12 L');
	const group = page.url();

	// backup, then change something, then restore (replace) and see the backup's state again
	await go(page, '/admin');
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('link', { name: 'Download a backup' }).click()
	]);
	const file = await download.path();
	await newItem(page, cid, 'Added after the backup', { quantity: '1' });

	await go(page, '/admin/restore');
	await page.getByLabel('Backup file').setInputFiles(file);
	await page.getByRole('button', { name: 'Check backup' }).click();
	await expect(page.getByTestId('restore-summary')).toContainText('Smoke home');
	await page.getByLabel('Type REPLACE to confirm').fill('REPLACE');
	await page.getByRole('button', { name: 'Delete everything and restore' }).click();
	await expect(page).toHaveURL(/\/login\?restored=1$/);
	await signIn(page, admin);

	await go(page, `/c/${cid}/items/${rice}`);
	await expect(page.getByTestId('item-qty')).toHaveText('4 ea');
	await expect(page.getByTestId('usage')).toContainText('3 ea');
	await go(page, `/c/${cid}/items/${kit}`);
	await expect(page.getByTestId('kit-status')).toHaveText('OK');
	await go(page, group);
	await expect(page.getByTestId('group-total')).toHaveText('12 L');
	await go(page, `/c/${cid}/items?q=after`);
	await expect(page.getByRole('link', { name: 'Added after the backup' })).toHaveCount(0);
	await go(page, `/c/${cid}/items?q=alarm`);
	await page.getByRole('link', { name: 'Smoke alarm' }).click();
	await expect(page.getByTestId('inspect-summary').first()).toContainText('Press test · OK');
});
