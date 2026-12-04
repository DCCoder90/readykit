/** Type-in tags on a phone: the item form's tag field. */
import { createCollection, expect, go, signUp, test } from './fixtures';

test('type a new tag on the item form', async ({ page }) => {
	await signUp(page, 'Pocket Tagger');
	const cid = await createCollection(page, 'Pocket tags');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Headlamp');
	const input = page.getByRole('combobox', { name: 'Tags' });
	await input.fill('Power cut');
	await input.press('Enter');
	await input.fill('Night,');
	await expect(page.getByRole('button', { name: 'Remove Night' })).toBeVisible();
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Headlamp');
	await expect(page.getByTestId('item-tag')).toHaveText(['Night', 'Power cut']);

	// editing shows the chips again; typed text not yet added still counts on save
	await page.getByRole('link', { name: 'Edit', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Remove Power cut' })).toBeVisible();
	await page.getByRole('combobox', { name: 'Tags' }).fill('Camping');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Headlamp');
	await expect(page.getByTestId('item-tag')).toHaveText(['Camping', 'Night', 'Power cut']);
});
