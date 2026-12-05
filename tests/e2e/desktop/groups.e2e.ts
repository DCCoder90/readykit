/** Rule groups with several conditions at desktop size: tag A and tag B, not category C. */
import type { Page } from '@playwright/test';
import { createCollection, expect, go, signUp, test } from '../fixtures';

async function category(page: Page, cid: string, name: string) {
	await go(page, `/c/${cid}/taxonomy`);
	await page.locator('#new-category').fill(name);
	await page.locator('form:has(#new-category)').getByRole('button').click();
	await expect(page.locator('#new-category')).toHaveValue('');
}

async function item(page: Page, cid: string, name: string, tags: string[], category?: string) {
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill(name);
	await page.getByLabel(/^Size of one/).fill('1');
	await page.getByLabel('Size unit').selectOption('L');
	const input = page.getByRole('combobox', { name: 'Tags' });
	for (const t of tags) {
		await input.fill(t);
		await input.press('Enter');
	}
	if (category) await page.getByLabel('Category').selectOption({ label: category });
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
}

test('build a rule from several conditions, then edit it', async ({ page }) => {
	await signUp(page, 'Rule User');
	const cid = await createCollection(page, 'Rule house');
	await category(page, cid, 'Spares');
	await item(page, cid, 'Main water', ['water', 'drinking']);
	await item(page, cid, 'Spare water', ['water', 'drinking'], 'Spares');
	await item(page, cid, 'Wash water', ['water']);

	await go(page, `/c/${cid}/groups/new`);
	await page.getByLabel('Name', { exact: true }).fill('Drinking, not spares');
	await page.getByLabel('Show totals in').selectOption('L');
	await page.getByLabel('Every item matching a rule').check();
	await page.getByLabel('Tag for condition 1').selectOption({ label: 'water' });
	await page.getByRole('button', { name: 'Add condition' }).click();
	await page.getByLabel('Tag for condition 2').selectOption({ label: 'drinking' });
	await page.getByRole('button', { name: 'Add condition' }).click();
	await page.getByLabel('Condition 3', { exact: true }).selectOption('category_not');
	await expect(page.getByLabel('Tag for condition 3')).toHaveCount(0);
	await page.getByLabel('Category for condition 3').selectOption({ label: 'Spares' });
	await page.getByRole('button', { name: 'Save' }).click();

	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Drinking, not spares');
	await expect(page.getByTestId('group-rule')).toHaveText(
		'Items meeting all of: tag water, tag drinking, not category Spares'
	);
	await expect(page.getByTestId('group-members').getByRole('link')).toHaveText(['Main water']);

	// edit: drop "not Spares" and match any condition
	await page.getByText('Edit group').click();
	await page.getByRole('button', { name: 'Remove condition 3' }).click();
	await page.getByLabel('Any condition').check();
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByTestId('group-rule')).toHaveText(
		'Items meeting any of: tag water, tag drinking'
	);
	await expect(page.getByTestId('group-members').getByRole('link')).toHaveCount(3);
});
