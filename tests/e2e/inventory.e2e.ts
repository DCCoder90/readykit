import { addLocation, createCollection, expect, go, signUp, test } from './fixtures';

test('locations, simple and batched items, search, trash and history', async ({ page }) => {
	await signUp(page, 'Inventory Tester');
	const cid = await createCollection(page, 'Home');

	const garage = await addLocation(page, cid, 'Garage');
	await addLocation(page, cid, 'Shelf A', 'Garage');
	await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Garage');

	// simple item in the sub-location
	await page.getByRole('link', { name: 'Add item here' }).click();
	await page.getByLabel('Name').fill('Headlamp');
	await page.getByLabel('Quantity').fill('3');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Headlamp');
	await expect(page.getByTestId('item-qty')).toHaveText('3 ea');

	// batched water: 0.5 L bottles, two batches
	await go(page, `/c/${cid}/items/new?location=${garage}`);
	await page.getByLabel('Name').fill('Bottled water');
	await page.getByLabel('Batches (with expiry dates)').check();
	await page.getByLabel('Counting unit').fill('ea');
	await page.getByLabel(/^Size of one/).fill('0.5');
	await page.getByLabel('Size unit').selectOption('L');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bottled water');

	for (const [qty, expiry] of [
		['24', '2027-05-01'],
		['12', '2026-09-01']
	]) {
		const form = page.locator('form[action="?/addBatch"]');
		if (!(await form.isVisible()))
			await page.getByText('Add batch', { exact: true }).first().click();
		await form.getByLabel('Quantity').fill(qty);
		await form.getByLabel('Printed expiry').fill(expiry);
		await form.getByRole('button', { name: 'Add batch' }).click();
		await expect(page.getByTestId('batches')).toContainText(`${qty} ea`);
	}
	await expect(page.getByTestId('item-qty')).toHaveText('36 ea');
	await expect(page.getByTestId('item-total')).toHaveText('18 L');
	// earliest expiry first
	await expect(page.getByTestId('batches').locator('li').first()).toContainText('12 ea');

	// edit a batch quantity
	const first = page.getByTestId('batches').locator('li').first();
	await first.getByText('Edit batch').click();
	await first.getByLabel('Quantity').fill('10');
	await first.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByTestId('item-qty')).toHaveText('34 ea');

	// search (accent/case-insensitive prefix)
	await go(page, `/c/${cid}/items?q=BOTT`);
	await expect(page.getByRole('link', { name: /Bottled water/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /Headlamp/ })).toHaveCount(0);
	await go(page, `/c/${cid}/items?q=shelf`);
	await expect(page.getByRole('link', { name: /Headlamp/ })).toBeVisible();

	// delete -> trash -> restore
	await page.getByRole('link', { name: /Headlamp/ }).click();
	await page.getByRole('button', { name: 'Delete item' }).click();
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/items$`));
	await go(page, `/c/${cid}/trash`);
	await expect(page.getByTestId('trash')).toContainText('Headlamp');
	await page.getByRole('button', { name: 'Restore' }).click();
	await expect(page.getByText('The trash is empty.')).toBeVisible();

	// history records create / update / delete / restore
	await go(page, `/c/${cid}/history`);
	for (const action of ['Created', 'Changed', 'Moved to trash', 'Restored']) {
		await expect(page.getByText(action, { exact: false }).first()).toBeVisible();
	}
});

test('a location with contents cannot be deleted', async ({ page }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Cabin');
	await addLocation(page, cid, 'Closet');
	await page.getByRole('link', { name: 'Add item here' }).click();
	await page.getByLabel('Name').fill('Blanket');
	await page.getByRole('button', { name: 'Save' }).click();
	await page.getByRole('link', { name: 'Closet' }).click();
	await page.getByRole('button', { name: 'Delete location' }).click();
	await expect(page.getByRole('alert')).toContainText(
		"Move or delete what's in this location first."
	);
});

test('imperial viewer sees converted totals', async ({ page }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Truck');
	await go(page, '/settings');
	await page.getByLabel('Units').selectOption('imperial');
	await page.getByRole('button', { name: 'Save' }).click();
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Water jug');
	await page.getByLabel('Quantity').fill('2');
	await page.getByLabel(/^Size of one/).fill('10');
	await page.getByLabel('Size unit').selectOption('L');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByTestId('item-total')).toHaveText('5.28 gal');
});
