/** The command palette on a phone: the header search icon opens it. */
import { createCollection, expect, go, signUp, test } from './fixtures';

test('the header search icon opens the palette', async ({ page }) => {
	await signUp(page, 'Pocket User');
	const cid = await createCollection(page, 'Pocket home');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Water filter');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Water filter');
	const filter = page.url().split('/items/')[1];

	await go(page, `/c/${cid}`);
	await page.getByRole('link', { name: 'Search' }).click();
	const palette = page.getByRole('dialog', { name: 'Quick find' });
	await expect(palette).toBeVisible();
	await expect(page).toHaveURL(new RegExp(`/c/${cid}$`));
	await page.getByRole('combobox', { name: 'Jump to' }).fill('water fil');
	await palette.getByRole('option', { name: /Water filter/ }).click();
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/items/${filter}$`));
	await expect(palette).toBeHidden();
});
