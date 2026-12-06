/** CSV import at desktop size: preview, import, re-import unchanged, errors block the import. */
import { createCollection, expect, go, signUp, test } from '../fixtures';

const CSV = [
	'name,location,category,tags,quantity,consumable',
	'Rope,Garage / Shelf,Tools,camping,2,no',
	'Matches,Garage / Shelf,Fire,camping,10,yes',
	'Tarp,Garage,Tools,,1,no'
].join('\n');

test('import items from CSV', async ({ page }) => {
	await signUp(page, 'Importer');
	const cid = await createCollection(page, 'Imports');
	await go(page, `/c/${cid}/items`);
	await page.getByTestId('import-csv').click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Import items');
	await page.locator('html[data-ready="1"]').waitFor({ state: 'attached' });

	await page.getByLabel('Or paste CSV').fill(CSV);
	await page.getByRole('button', { name: 'Preview' }).click();
	const counts = page.getByTestId('import-counts');
	await expect(counts).toContainText('3 to create');
	await expect(page.getByTestId('import-plan')).toContainText(
		'New locations: Garage, Garage / Shelf'
	);
	await expect(page.getByTestId('import-plan')).toContainText('New categories: Tools, Fire');
	await page.getByRole('button', { name: 'Import 3 rows' }).click();
	await expect(page.getByTestId('import-done')).toContainText('3 created, 0 updated, 0 unchanged');

	await page.getByRole('link', { name: 'View items' }).click();
	for (const name of ['Rope', 'Matches', 'Tarp'])
		await expect(page.getByRole('link', { name, exact: true })).toBeVisible();

	// the same file again: nothing to do
	await go(page, `/c/${cid}/items/import`);
	await page.locator('html[data-ready="1"]').waitFor({ state: 'attached' });
	await page.getByLabel('Or paste CSV').fill(CSV);
	await page.getByRole('button', { name: 'Preview' }).click();
	await expect(page.getByTestId('import-counts')).toContainText('3 unchanged');
	await expect(page.getByRole('button', { name: 'Import 0 rows' })).toBeDisabled();

	// a bad row blocks the whole import
	await page.getByLabel('Or paste CSV').fill('name,quantity\nRope,-1\nSaw,1\n');
	await page.getByRole('button', { name: 'Preview' }).click();
	await expect(page.getByTestId('import-counts')).toContainText('1 with errors');
	await expect(page.getByTestId('import-error')).toContainText('negative');
	await expect(page.getByRole('button', { name: /^Import \d+ rows$/ })).toBeDisabled();
});
