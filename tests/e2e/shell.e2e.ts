/** The phone shell (Pixel 7, 412px): bottom nav only, the sidebar is display:none. */
import { createCollection, expect, signUp, test } from './fixtures';

test('phones get the bottom nav with its five tabs and no sidebar', async ({ page }) => {
	await signUp(page, 'Phone User');
	await createCollection(page, 'Phone home');
	const nav = page.getByRole('navigation', { name: 'Main' });
	await expect(nav).toHaveCount(1);
	await expect(page.locator('.sidebar')).toBeHidden();
	await expect(nav.getByRole('link')).toHaveText([
		'Home',
		'Locations',
		'Items',
		'Shopping',
		'More'
	]);
	await expect(page.getByRole('link', { name: 'Quick find' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Search' })).toBeVisible();
	await nav.getByRole('link', { name: 'More' }).click();
	await expect(page.getByRole('main').getByRole('link', { name: 'Kits' })).toBeVisible();
	await expect(page.getByRole('main').getByRole('link', { name: 'Inspections' })).toBeVisible();
});
