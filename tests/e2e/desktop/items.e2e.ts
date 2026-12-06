/** The items table at desktop size: sortable headers, filter chips, attention filters, CSV export. */
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { addLocation, createCollection, expect, go, signUp, test } from '../fixtures';

async function item(page: Page, cid: string, loc: string, name: string, qty: string, min = '') {
	await go(page, `/c/${cid}/items/new?location=${loc}`);
	await page.getByLabel('Name').fill(name);
	await page.getByLabel('Quantity').fill(qty);
	if (min) await page.getByLabel('Minimum to keep').fill(min);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
}

const firstColumn = (page: Page) =>
	page.getByTestId('items-table').locator('tbody tr td:first-child a');

test('sort the table, filter by attention, export CSV with formulas escaped', async ({
	page,
	request
}) => {
	await signUp(page, 'Table User');
	const cid = await createCollection(page, 'Lake house');
	const shed = await addLocation(page, cid, 'Shed');
	await item(page, cid, shed, 'Bandages', '10');
	await item(page, cid, shed, '=cmd', '3');
	await item(page, cid, shed, 'Candles', '1', '4');

	// the dashboard tile opens the items list filtered to that attention list
	await go(page, `/c/${cid}`);
	await expect(page.getByTestId('kpi-restock')).toHaveAttribute(
		'href',
		`/c/${cid}/items?attention=restock`
	);
	await expect(page.getByTestId('kpi-overdue')).not.toHaveAttribute('href');
	await page.getByTestId('kpi-restock').click();
	await expect(firstColumn(page)).toHaveText(['Candles']);
	const chips = page.getByRole('list', { name: 'Active filters' });
	await expect(chips.getByRole('link')).toHaveCount(1);
	await expect(chips.getByRole('link')).toContainText('Attention: To restock');
	await chips.getByRole('link').click();
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/items$`));
	await expect(firstColumn(page)).toHaveCount(3);

	// sortable headers are links; aria-sort marks the sorted column
	const table = page.getByTestId('items-table');
	await table.getByRole('link', { name: 'On hand' }).click();
	await expect(page).toHaveURL(/\?sort=quantity$/);
	await expect(table.locator('th[aria-sort="ascending"]')).toContainText('On hand');
	await expect(firstColumn(page)).toHaveText(['Candles', '=cmd', 'Bandages']);
	await table.getByRole('link', { name: 'On hand' }).click();
	await expect(page).toHaveURL(/\?sort=quantity&dir=desc$/);
	await expect(table.locator('th[aria-sort="descending"]')).toContainText('On hand');
	await expect(firstColumn(page)).toHaveText(['Bandages', '=cmd', 'Candles']);
	// the name link holds only the item name
	await expect(page.getByRole('link', { name: 'Bandages', exact: true })).toHaveAttribute(
		'href',
		/\/items\/[^/]+$/
	);

	// the export uses the same query
	await expect(page.getByTestId('export-csv')).toHaveAttribute(
		'href',
		`/c/${cid}/items/export.csv?sort=quantity&dir=desc`
	);
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.getByTestId('export-csv').click()
	]);
	expect(download.suggestedFilename()).toMatch(
		/^readykit-lake-house-items-\d{4}-\d{2}-\d{2}\.csv$/
	);
	const csv = fs.readFileSync(await download.path(), 'utf8');
	expect(csv.startsWith('\uFEFFid,name,is_kit,consumable,status,')).toBe(true);
	const lines = csv.slice(1).split('\r\n');
	expect(lines.at(-1)).toBe('');
	expect(lines.slice(1, -1).map((l) => l.split(',')[1])).toEqual(['Bandages', "'=cmd", 'Candles']);
	expect(lines[2]).toContain(',3,ea,,Shed,');

	// the export needs a session
	const res = await request.get(`/c/${cid}/items/export.csv`, { maxRedirects: 0 });
	expect(res.status()).toBe(303);
});
