/** Inspect from the item page at desktop size: a general check, or one of the item's checks. */
import { createCollection, expect, go, signUp, test } from '../fixtures';

test('inspect any item: a general check, then a scheduled check done early', async ({ page }) => {
	await signUp(page, 'Spot Checker');
	const cid = await createCollection(page, 'Spot checks');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Crowbar');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Crowbar');
	const itemUrl = page.url();

	// no checks yet: the general check is the only choice
	await page.getByRole('link', { name: 'Inspect', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspect Crowbar');
	await expect(page.getByTestId('inspect-choice').getByRole('radio')).toHaveCount(1);
	await expect(page.getByLabel('General check (no schedule)')).toBeChecked();
	await page.getByLabel('Needs attention').check();
	await page.getByLabel('Notes').fill('surface rust');
	await page.getByRole('button', { name: 'Save inspection' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspection saved');

	// a scheduled check: preselected when it is the only one, and doing it moves its due date
	await go(page, itemUrl);
	await page.getByText('Add inspection point', { exact: true }).first().click();
	const form = page.locator('form[action="?/addPoint"]');
	await form.getByLabel('Name').fill('Wire brush');
	await form.getByLabel(/^Checklist/).fill('- Brush the shaft');
	await form.getByLabel('Every').fill('6');
	await form.getByLabel('Interval unit').selectOption('months');
	await form.getByRole('button', { name: 'Add inspection point' }).click();
	await expect(page.getByTestId('points')).toContainText('Due today');

	await page.getByRole('link', { name: 'Inspect', exact: true }).first().click();
	await expect(page.getByTestId('inspect-choice').getByRole('radio')).toHaveCount(2);
	await expect(page.getByRole('radio', { name: /Wire brush/ })).toBeChecked();
	await expect(page.getByLabel('Brush the shaft')).toBeVisible();
	await page.getByLabel('OK', { exact: true }).check();
	await page.getByRole('button', { name: 'Save inspection' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspection saved');
	await go(page, itemUrl);
	await expect(page.getByTestId('points')).not.toContainText('Due today');
});
