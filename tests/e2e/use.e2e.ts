import { createCollection, expect, go, signUp, test } from './fixtures';

test('Use on a batched item requires choosing a batch; rotation adds to shopping', async ({
	page
}) => {
	await signUp(page, 'User of things');
	const cid = await createCollection(page, 'Use');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Rice');
	await page.getByLabel('Batches (with expiry dates)').check();
	// a new item switched to batches starts out consumable
	await expect(page.getByLabel('Consumable')).toBeChecked();
	await page.getByLabel('Minimum to keep').fill('5');
	await page.getByLabel('Rotate-soon window (days)').fill('36500');
	await page.getByRole('button', { name: 'Save' }).click();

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

	// no batch chosen -> refused, nothing changes
	await page.getByRole('link', { name: 'Use', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Use: Rice');
	const batchInputs = page.getByTestId('use-batches').getByLabel('Amount from this batch');
	await expect(batchInputs).toHaveCount(2);
	for (const i of await batchInputs.all()) await expect(i).toHaveValue('');
	await page.getByLabel('Reason').selectOption('trip');
	await page.getByRole('button', { name: 'Record use' }).click();
	await expect(page.getByRole('alert')).toContainText(
		'This item is tracked in batches — choose a batch.'
	);

	// choose the second batch explicitly
	await page.getByTestId('use-batches').getByLabel('Amount from this batch').nth(1).fill('3');
	await page.getByLabel('Reason').selectOption('trip');
	await page.getByRole('button', { name: 'Record use' }).click();
	await expect(page.getByRole('status')).toHaveText('Use recorded.');
	await expect(page.getByTestId('item-qty')).toHaveText('4 ea');
	await expect(page.getByTestId('usage')).toContainText('3 ea · Trip / used');

	// below the minimum (4 < 5) -> auto shopping row
	await go(page, `/c/${cid}/shopping`);
	await expect(page.getByTestId('shopping-open')).toContainText('Rice × 1 ea');
	await expect(page.getByTestId('shopping-open')).toContainText('Below minimum');

	// rotate soon (window is wide) -> rotation with replacement
	await go(page, `/c/${cid}`);
	await page.getByTestId('dash-rotate').getByRole('link').first().click();
	await expect(page.getByLabel('Reason')).toHaveValue('rotation');
	await expect(page.getByLabel('Add a replacement to the shopping list')).toBeChecked();
	await page.getByTestId('use-batches').getByLabel('Amount from this batch').first().fill('1');
	await page.getByRole('button', { name: 'Record use' }).click();
	await expect(page.getByTestId('item-qty')).toHaveText('3 ea');

	await go(page, `/c/${cid}/shopping`);
	const open = page.getByTestId('shopping-open');
	// the below-minimum auto row already asks for rice (updated: 5 - 3), so "add replacement"
	// does not add a second row for the same item
	await expect(open.locator('li')).toHaveCount(1);
	await expect(open).toContainText('Rice × 2 ea');
	await expect(open).not.toContainText('Rotation');
	const riceUrl = (await open.getByRole('link', { name: 'Rice' }).getAttribute('href')) as string;
	await open.locator('li', { hasText: 'Rice' }).getByRole('button', { name: 'Bought' }).click();
	await expect(page.getByText('Nothing to buy.')).toBeVisible();
	// bought stays bought while the item is still below its minimum, even after an edit
	await go(page, `${riceUrl}/edit`);
	await page.getByLabel('Notes').fill('rotated');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rice');
	await go(page, `/c/${cid}/shopping`);
	await expect(page.getByText('Nothing to buy.')).toBeVisible();
});

test('Use on a simple item, and the manual shopping list', async ({ page }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Simple use');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Lamp oil');
	await page.getByLabel('Counting unit').fill('L');
	await page.getByLabel('Quantity').fill('2.5');
	await page.getByLabel('Consumable').check();
	await page.getByRole('button', { name: 'Save' }).click();
	await page.getByRole('link', { name: 'Use', exact: true }).click();
	await page.getByLabel('Quantity').fill('3');
	await page.getByLabel('Reason').selectOption('trip');
	await page.getByRole('button', { name: 'Record use' }).click();
	await expect(page.getByRole('alert')).toContainText("There isn't that much in stock.");
	await page.getByLabel('Quantity').fill('0.75');
	await page.getByLabel('Reason').selectOption('damaged');
	await page.getByRole('button', { name: 'Record use' }).click();
	await expect(page.getByTestId('item-qty')).toHaveText('1.75 L');

	await go(page, `/c/${cid}/shopping`);
	await page.getByLabel('What').fill('Matches');
	await page.getByLabel('Quantity').fill('2');
	await page.getByRole('button', { name: 'Add to list' }).click();
	const open = page.getByTestId('shopping-open');
	await expect(open).toContainText('Matches × 2');
	await open.locator('li', { hasText: 'Matches' }).getByRole('button', { name: 'Dismiss' }).click();
	await expect(page.getByText('Nothing to buy.')).toBeVisible();
});

test('only consumable items offer Use; Inspect is on every item', async ({ page }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Tools');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Shovel');
	await page.getByLabel('Quantity').fill('1');
	await expect(page.getByLabel('Consumable')).not.toBeChecked();
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shovel');
	await expect(page.getByRole('link', { name: 'Use', exact: true })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Inspect', exact: true })).toBeVisible();
	await expect(page.getByTestId('consumable-badge')).toHaveCount(0);

	await page.getByRole('link', { name: 'Edit', exact: true }).click();
	await page.getByLabel('Consumable').check();
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByTestId('consumable-badge')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Use', exact: true })).toBeVisible();
});
