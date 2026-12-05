import { addLocation, createCollection, expect, go, signUp, test } from './fixtures';
import type { Page } from '@playwright/test';

async function item(
	page: Page,
	cid: string,
	loc: string,
	name: string,
	qty: string,
	size?: [string, string]
) {
	await go(page, `/c/${cid}/items/new?location=${loc}`);
	await page.getByLabel('Name').fill(name);
	await page.getByLabel('Quantity').fill(qty);
	if (size) {
		await page.getByLabel(/^Size of one/).fill(size[0]);
		await page.getByLabel('Size unit').selectOption(size[1]);
	}
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
}

test('group totals, progress, days of supply, pinned tile and location totals', async ({
	page
}) => {
	await signUp(page, 'Group Keeper');
	const cid = await createCollection(page, 'Water');
	const garage = await addLocation(page, cid, 'Garage');
	await item(page, cid, garage, 'Water jugs', '2', ['1', 'gal']);
	await item(page, cid, garage, 'Water bottles', '24', ['0.5', 'L']);
	await item(page, cid, garage, 'Filters', '4');

	await go(page, `/c/${cid}/groups/new`);
	await page.getByLabel('Name', { exact: true }).fill('Drinking water');
	await page.getByLabel('Show totals in').selectOption('L');
	await page.getByLabel(/^Target/).fill('40');
	await page.getByLabel(/^Daily need/).fill('4');
	await page.getByLabel('Pin to the dashboard').check();
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Drinking water');

	for (const name of ['Water jugs', 'Water bottles', 'Filters']) {
		await page.getByLabel('Add to group').selectOption({ label: name });
		await page.getByRole('button', { name: 'Add to group' }).click();
		await expect(page.getByText(name, { exact: true })).toBeVisible();
	}
	// 2 gal = 7.57 L, 24 × 0.5 L = 12 L
	await expect(page.getByTestId('group-total')).toHaveText('19.57 L');
	await expect(page.getByTestId('group-progress')).toHaveText('49% of 40 L');
	await expect(page.getByTestId('group-days')).toHaveText('4.8 days of supply');
	await expect(page.getByTestId('group-members')).toContainText('Water jugs');
	await expect(page.getByTestId('group-excluded')).toContainText('Filters');
	await expect(page.getByTestId('group-excluded')).toContainText('no size set');

	await page.getByRole('button', { name: 'Remove Water jugs' }).click();
	await expect(page.getByTestId('group-total')).toHaveText('12 L');

	await go(page, `/c/${cid}`);
	const tile = page.getByTestId('dash-groups').getByTestId('group-tile');
	await expect(tile).toContainText('Drinking water');
	await expect(tile).toContainText('12 L');
	await expect(tile).toContainText('30% of 40 L');

	await go(page, `/c/${cid}/locations/${garage}`);
	const totals = page.getByTestId('location-totals');
	await expect(totals).toContainText('19.57 L');
	await expect(totals).toContainText('4 ea');

	// an imperial viewer sees gallons
	await go(page, '/settings');
	await page.getByLabel('Units').selectOption('imperial');
	await page.getByRole('button', { name: 'Save' }).click();
	await go(page, `/c/${cid}/locations/${garage}`);
	await expect(page.getByTestId('location-totals')).toContainText('5.17 gal');
});

test('rule groups follow the rule', async ({ page }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Fuel');
	const shed = await addLocation(page, cid, 'Shed');
	await item(page, cid, shed, 'Gas can A', '1', ['5', 'gal']);
	await item(page, cid, shed, 'Gas can B', '1', ['2', 'gal']);
	await item(page, cid, shed, 'Lamp oil', '1', ['1', 'L']);
	await go(page, `/c/${cid}/groups/new`);
	await page.getByLabel('Name', { exact: true }).fill('Gasoline');
	await page.getByLabel('Show totals in').selectOption('gal');
	await page.getByLabel('Every item matching a rule').check();
	await page.getByLabel('Condition 1', { exact: true }).selectOption('name');
	await page.getByLabel('Text for condition 1').fill('gas can');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gasoline');
	await expect(page.getByTestId('group-total')).toHaveText('26.5 L');
	await expect(page.getByTestId('group-members')).not.toContainText('Lamp oil');
	await expect(page.getByLabel('Add to group')).toHaveCount(0);
	await expect(page.getByTestId('group-rule')).toHaveText(
		'Items meeting all of: name contains “gas can”'
	);
});
