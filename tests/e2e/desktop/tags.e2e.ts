/** Type-in tags at desktop size: the item form, the multi-tag filter and bulk tagging. */
import type { Page } from '@playwright/test';
import { createCollection, expect, go, signUp, test } from '../fixtures';

async function item(page: Page, cid: string, name: string, tags: string[] = []) {
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill(name);
	const input = page.getByRole('combobox', { name: 'Tags' });
	for (const t of tags) {
		await input.fill(t);
		await input.press('Enter');
	}
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
}

const names = (page: Page) => page.getByTestId('items-table').locator('tbody tr td:first-child a');

test('type tags on an item, filter by two tags, bulk-add a tag', async ({ page }) => {
	await signUp(page, 'Tag User');
	const cid = await createCollection(page, 'Tag house');

	// a new tag typed on the new-item form, then an existing one with other casing
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Tarp');
	const input = page.getByRole('combobox', { name: 'Tags' });
	await input.fill('Camping');
	await expect(page.getByRole('option', { name: 'Create “Camping”' })).toBeVisible();
	await input.press('Enter');
	await expect(page.getByRole('button', { name: 'Remove Camping' })).toBeVisible();
	await input.fill('shelter, rain gear,');
	await expect(page.getByRole('button', { name: 'Remove rain gear' })).toBeVisible();
	await page.getByRole('button', { name: 'Remove rain gear' }).click();
	await input.press('Backspace'); // removes "shelter"
	await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(1);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tarp');
	await expect(page.getByTestId('item-tag')).toHaveText(['Camping']);

	// the tag exists on the taxonomy page
	await go(page, `/c/${cid}/taxonomy`);
	const tagSection = page
		.locator('section')
		.filter({ has: page.getByRole('heading', { name: 'Tags', exact: true }) });
	await expect(tagSection.locator('li input[name="name"]')).toHaveValue('Camping');

	// typing a known name in other casing suggests and reuses it
	await item(page, cid, 'Stove', ['camping', 'Cooking']);
	await expect(page.getByTestId('item-tag')).toHaveText(['Camping', 'Cooking']);
	await item(page, cid, 'Pot', ['cooking']);

	// filter by two tags: only items with both
	await go(page, `/c/${cid}/items`);
	await page.locator('summary', { hasText: 'Filters' }).click();
	const filter = page.getByRole('combobox', { name: 'Tags' });
	await filter.fill('camp');
	await expect(page.getByRole('option', { name: 'Camping' })).toBeVisible();
	await filter.press('Enter');
	await filter.fill('cook');
	await filter.press('Enter');
	await filter.press('Enter'); // empty: submits the filter form
	await expect(page).toHaveURL(/[?&]tag=[^&]+&tag=[^&]+/);
	await expect(names(page)).toHaveText(['Stove']);
	const chips = page.getByRole('list', { name: 'Active filters' });
	await expect(chips.getByRole('link', { name: /Tag: Camping/ })).toBeVisible();
	await chips.getByRole('link', { name: /Tag: Camping/ }).click();
	await expect(names(page)).toHaveText(['Pot', 'Stove']);

	await go(page, `/c/${cid}/items`);
	await expect(names(page)).toHaveText(['Pot', 'Stove', 'Tarp']);

	// bulk: select two rows and add a new tag to both
	await page.getByRole('checkbox', { name: 'Select Pot' }).check();
	await page.getByRole('checkbox', { name: 'Select Tarp' }).check();
	const bar = page.getByTestId('bulk-bar');
	await expect(bar).toContainText('2 selected');
	const add = bar.getByRole('combobox', { name: 'Add tags' });
	await add.fill('Outdoor');
	await add.press('Enter');
	await bar.getByRole('button', { name: 'Change tags' }).click();
	await expect(page.getByTestId('bulk-done')).toHaveText('2 items changed.');
	await expect(bar).toBeHidden();

	await page.getByRole('link', { name: 'Tarp', exact: true }).click();
	await expect(page.getByTestId('item-tag')).toHaveText(['Camping', 'Outdoor']);
	// the tag chip on an item opens the list filtered by it
	await page.getByTestId('item-tag').filter({ hasText: 'Outdoor' }).click();
	await expect(names(page)).toHaveText(['Pot', 'Tarp']);

	// bulk remove: only tags on the selected items are offered
	await page.getByRole('checkbox', { name: 'Select all on this page' }).check();
	const remove = bar.getByRole('combobox', { name: 'Remove tags' });
	await remove.fill('out');
	await remove.press('Enter');
	await bar.getByRole('button', { name: 'Change tags' }).click();
	await expect(page.getByTestId('bulk-done')).toHaveText('2 items changed.');
	await expect(page.getByTestId('items-table')).toHaveCount(0);
});
