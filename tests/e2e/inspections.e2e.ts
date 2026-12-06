import path from 'node:path';
import { createCollection, expect, go, signUp, test } from './fixtures';

test('inspection point: due on the dashboard, inspect flow, next due, photo, history', async ({
	page
}) => {
	await signUp(page, 'Inspector');
	const cid = await createCollection(page, 'Inspections');
	await expect(page.getByTestId('all-clear')).toBeVisible();

	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Smoke alarm');
	await page.getByLabel('Quantity').fill('2');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Smoke alarm');
	const itemUrl = page.url();

	await page.getByText('Add inspection point', { exact: true }).first().click();
	const form = page.locator('form[action="?/addPoint"]');
	await form.getByLabel('Name').fill('Test alarm');
	await form.getByLabel(/^Checklist/).fill('- Press the test button\n- Hear the beep');
	await form.getByLabel('Every').fill('1');
	await form.getByLabel('Interval unit').selectOption('months');
	await form.getByRole('button', { name: 'Add inspection point' }).click();
	const points = page.getByTestId('points');
	await expect(points).toContainText('Test alarm');
	await expect(points).toContainText('Every month');
	// never inspected: due today (first-inspection catch-up)
	await expect(points).toContainText('Due today');

	await go(page, `/c/${cid}`);
	await expect(page.getByTestId('dash-due-soon')).toContainText('Smoke alarm · Test alarm');

	// inspect flow: checklist -> result -> recount -> save
	await go(page, itemUrl);
	await page.getByTestId('points').getByRole('link', { name: 'Inspect' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspect: Test alarm');
	await page.getByLabel('Press the test button').check();
	await page.getByLabel('Hear the beep').check();
	await page.getByLabel('OK').check();
	await page.getByLabel(/^Recount/).fill('1');
	await page.getByLabel('Notes').fill('one unit missing');
	await page.getByRole('button', { name: 'Save inspection' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspection saved');
	await expect(page.getByTestId('next-due')).toContainText('Next due');

	// photo on the inspection
	await page.locator('html[data-ready="1"]').waitFor({ state: 'attached' });
	await page
		.getByLabel('Add photos or files')
		.setInputFiles(path.resolve('tests/fixtures/images/sample.heic'));
	await expect(page.locator('img[src*="/files/"]').first()).toBeVisible({ timeout: 30_000 });
	await page.getByRole('link', { name: 'Done' }).click();

	// recount applied; due badge moved; history shows the inspection
	await expect(page.getByTestId('item-qty')).toHaveText('1 ea');
	await expect(page.getByTestId('points')).not.toContainText('Due today');
	await expect(page.getByTestId('inspect-summary').first()).toContainText('Test alarm · OK');
	await page.getByRole('link', { name: 'Test alarm' }).click();
	const history = page.getByTestId('inspections');
	await expect(history).toContainText('OK');
	await expect(history).toContainText('Counted 1 ea');
	await expect(history).toContainText('one unit missing');
	await expect(history.locator('img')).toHaveCount(1);

	await go(page, `/c/${cid}`);
	await expect(page.getByTestId('all-clear')).toBeVisible();
});

test('a result is required and future dates are refused', async ({ page }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Validation');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Fire extinguisher');
	await page.getByRole('button', { name: 'Save' }).click();
	await page.getByText('Add inspection point', { exact: true }).first().click();
	const form = page.locator('form[action="?/addPoint"]');
	await form.getByLabel('Name').fill('Gauge');
	await form.getByRole('button', { name: 'Add inspection point' }).click();
	// point actions only work under the point's own item
	const pointHref = (await page
		.getByRole('link', { name: 'Gauge' })
		.getAttribute('href')) as string;
	const wrongItem = pointHref.replace(/items\/[^/]+/, 'items/00000000-0000-0000-0000-000000000000');
	const res = await page.request.post(`${wrongItem}?/delete`, {
		headers: { origin: new URL(page.url()).origin },
		form: {}
	});
	expect(res.status()).toBe(404);
	await expect(page.getByTestId('points')).toContainText('Gauge');

	await page.getByTestId('points').getByRole('link', { name: 'Inspect' }).click();
	await page.locator('html[data-ready="1"]').waitFor({ state: 'attached' });

	// browser validation blocks a missing result
	await page.getByRole('button', { name: 'Save inspection' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspect: Gauge');

	// the server refuses a future date even if the browser's max is bypassed
	await page.getByLabel('OK').check();
	await page.getByLabel('Date').evaluate((el: HTMLInputElement) => {
		el.removeAttribute('max');
		el.value = '2999-01-01';
	});
	await page.getByRole('button', { name: 'Save inspection' }).click();
	await expect(page.getByRole('alert')).toContainText('Some fields are missing or invalid.');
});

test('expired and expiring batches appear on the dashboard', async ({ page }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Pantry');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Canned soup');
	await page.getByLabel('Batches (with expiry dates)').check();
	await page.getByRole('button', { name: 'Save' }).click();
	await page.getByText('Add batch', { exact: true }).first().click();
	const form = page.locator('form[action="?/addBatch"]');
	await form.getByLabel('Quantity').fill('6');
	await form.getByLabel('Printed expiry').fill('2020-01-31');
	await form.getByRole('button', { name: 'Add batch' }).click();
	await expect(page.getByTestId('batches')).toContainText('6 ea');
	await go(page, `/c/${cid}`);
	await expect(page.getByTestId('dash-expiring')).toContainText('Canned soup · 6 ea');
	await expect(page.getByTestId('dash-expiring')).toContainText('Expired');
});
