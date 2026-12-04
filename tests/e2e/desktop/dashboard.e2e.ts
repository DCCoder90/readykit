/** The dashboard at desktop size: KPI tiles, charts, and the Customize dialog (hide, reorder). */
import { createCollection, expect, go, signUp, test } from '../fixtures';

/** YYYY-MM-DD `days` from now (UTC). */
const inDays = (days: number) =>
	new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test('charts render; hiding and reordering widgets persist after a reload', async ({ page }) => {
	await signUp(page, 'Chart User');
	const cid = await createCollection(page, 'Metrics home');

	// a batched item expiring in about three weeks, then one use from it
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Water pouch');
	await page.getByLabel('Batches (with expiry dates)').check();
	await page.getByRole('button', { name: 'Save' }).click();
	await page.getByText('Add batch', { exact: true }).first().click();
	const form = page.locator('form[action="?/addBatch"]');
	await form.getByLabel('Quantity').fill('4');
	await form.getByLabel('Printed expiry').fill(inDays(21));
	await form.getByRole('button', { name: 'Add batch' }).click();
	await expect(page.getByTestId('batches')).toContainText('4 ea');
	await page.getByRole('link', { name: 'Use', exact: true }).click();
	await page.getByTestId('use-batches').getByLabel('Amount from this batch').first().fill('1');
	await page.getByLabel('Reason').selectOption('trip');
	await page.getByRole('button', { name: 'Record use' }).click();
	await expect(page.getByRole('status')).toHaveText('Use recorded.');

	await go(page, `/c/${cid}`);
	await expect(page.locator('main.page.wide')).toBeVisible();
	// no inline search form any more (the top bar has quick find)
	await expect(page.locator('main form[role="search"]')).toHaveCount(0);

	// KPI tiles
	await expect(page.getByTestId('kpi-items')).toContainText('1');
	await expect(page.getByTestId('kpi-uses')).toContainText('1');
	await expect(page.getByTestId('kpi-items')).toHaveAttribute('href', `/c/${cid}/items`);

	// charts: inline SVG with an accessible name and a data table
	const expiry = page.locator('#w-expiry_chart');
	await expect(expiry.locator('figure svg[role="img"]')).toBeVisible();
	await expect(expiry.locator('figure svg path.mark')).toHaveCount(1);
	await expect(expiry.locator('figcaption')).toContainText('1 batch expires in the next 90 days.');
	await expiry.getByText('Show data').click();
	await expect(expiry.locator('table tbody tr')).not.toHaveCount(0);

	const usage = page.locator('#w-usage_chart');
	await expect(usage.locator('figure svg[role="img"]')).toBeVisible();
	await expect(usage).toContainText('1 use in the last 30 days.');
	await expect(usage).toContainText('Trip / used');
	await expect(page.locator('#w-kit_donut')).toContainText('No kits yet.');

	// the usage period scopes the usage chart and tile
	await page
		.getByRole('group', { name: 'Usage period' })
		.getByRole('link', { name: '90 days' })
		.click();
	await expect(page).toHaveURL(/\?days=90$/);
	await expect(usage).toContainText('1 use in the last 90 days.');
	await expect(page.getByTestId('kpi-uses')).toContainText('last 90 days');

	// hide the expiry chart
	const dialog = page.locator('dialog.customize');
	await page.getByTestId('dash-customize').click();
	await expect(dialog).toBeVisible();
	await dialog.getByRole('checkbox', { name: 'Upcoming expiries' }).uncheck();
	await dialog.getByRole('button', { name: 'Apply' }).click();
	await expect(dialog).toBeHidden();
	await expect(expiry).toHaveCount(0);

	// move the summary tiles down twice: needs attention (empty), readiness, then the tiles
	await page.getByTestId('dash-customize').click();
	await dialog.getByRole('button', { name: 'Move Summary tiles down' }).click();
	await expect(dialog.locator('.wlist li').first()).toContainText('Needs attention');
	await dialog.getByRole('button', { name: 'Move Summary tiles down' }).click();
	await expect(dialog.locator('.wlist li').nth(2)).toContainText('Summary tiles');
	await dialog.getByRole('button', { name: 'Close' }).click();

	await page.reload();
	await expect(expiry).toHaveCount(0);
	const ids = await page
		.locator('.dash-grid > .w')
		.evaluateAll((els) => els.map((e) => e.id).slice(0, 2));
	expect(ids).toEqual(['w-readiness', 'w-kpis']);
	await page.getByTestId('dash-customize').click();
	await expect(dialog.getByRole('checkbox', { name: 'Upcoming expiries' })).not.toBeChecked();
	await expect(dialog.getByRole('checkbox', { name: 'Summary tiles' })).toBeChecked();
});
