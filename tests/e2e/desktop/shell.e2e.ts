/** The desktop shell (1440×900): sidebar navigation, top bar, navigation prefs, landing page. */
import { createCollection, expect, go, signUp, test } from '../fixtures';

test('the sidebar replaces the bottom nav and reaches every page', async ({ page }) => {
	await signUp(page, 'Desk User');
	const cid = await createCollection(page, 'Desk home');
	const nav = page.getByRole('navigation', { name: 'Main' });

	// one navigation at a time: the sidebar is shown, the bottom nav is display:none
	await expect(nav).toHaveCount(1);
	await expect(page.locator('.sidebar')).toBeVisible();
	await expect(page.locator('.bottomnav')).toBeHidden();
	await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');

	// pages that were only reachable through "More" on a phone
	for (const [name, path] of [
		['Groups', '/groups'],
		['Kit templates', '/templates'],
		['Categories and tags', '/taxonomy'],
		['QR labels', '/labels'],
		['History', '/history'],
		['Trash', '/trash'],
		['Collection settings', '/settings']
	] as const) {
		await nav.getByRole('link', { name, exact: true }).click();
		await expect(page).toHaveURL(new RegExp(`/c/${cid}${path}$`));
		await expect(nav.getByRole('link', { name, exact: true })).toHaveAttribute(
			'aria-current',
			'page'
		);
	}

	// Kits is the items list filtered to kits, and is current instead of Items
	await nav.getByRole('link', { name: 'Kits', exact: true }).click();
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/items\\?kits=1$`));
	await expect(nav.getByRole('link', { name: 'Kits', exact: true })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(nav.getByRole('link', { name: 'Items', exact: true })).not.toHaveAttribute(
		'aria-current',
		'page'
	);

	await nav.getByRole('link', { name: 'Inspections', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inspections');

	// account pages keep the shell, with the same collection
	await nav.getByRole('link', { name: 'Your settings', exact: true }).click();
	await expect(page).toHaveURL(/\/settings$/);
	await expect(page.locator('.sidebar')).toBeVisible();
	await expect(page.locator('#collection-switcher')).toHaveValue(cid);
	await nav.getByRole('link', { name: 'Home', exact: true }).click();
	await expect(page).toHaveURL(new RegExp(`/c/${cid}$`));

	// top bar: quick find (palette trigger), scan, new item
	await expect(page.getByRole('link', { name: 'Quick find' })).toBeVisible();
	await page.getByRole('link', { name: 'New item' }).click();
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/items/new$`));
	await page.getByRole('banner').getByRole('link', { name: 'Scan' }).click();
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/scan$`));
});

test('the theme toggle in the top bar persists', async ({ page }) => {
	await signUp(page, 'Toggle User');
	await createCollection(page, 'Toggle home');
	await page.emulateMedia({ colorScheme: 'light' });
	// the toggle repaints at once and saves in the background: wait for the save before reloading
	const toggle = async () => {
		const saved = page.waitForResponse(
			(r) => r.url().includes('/settings/appearance') && r.request().method() === 'POST'
		);
		await page.getByRole('button', { name: 'Toggle colour scheme' }).click();
		await saved;
	};
	await toggle();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await toggle();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('navigation prefs: hide, pin, reorder, and the landing page', async ({ page }) => {
	await signUp(page, 'Nav User');
	const cid = await createCollection(page, 'Nav home');
	const nav = page.getByRole('navigation', { name: 'Main' });
	await nav.getByRole('link', { name: 'Appearance', exact: true }).click();
	await expect(page).toHaveURL(/\/settings\/appearance$/);

	const prefs = page.getByTestId('nav-prefs');
	await prefs.getByLabel('Hide Trash').check();
	await prefs.getByLabel('Pin QR labels').check();
	await expect(prefs.getByLabel('Hide Home')).toHaveCount(0); // always shown
	await prefs.getByRole('button', { name: 'Set navigation' }).click();
	await expect(page.getByRole('status')).toHaveText('Navigation set.');

	await expect(nav.getByRole('link', { name: 'Trash', exact: true })).toHaveCount(0);
	const pinned = nav.getByRole('list', { name: 'Pinned' });
	await expect(pinned.getByRole('link', { name: 'QR labels' })).toBeVisible();
	await expect(nav.getByRole('link', { name: 'QR labels' })).toHaveCount(1);

	// up/down within a section (the checkboxes are kept)
	await prefs.getByRole('button', { name: 'Move Shopping up' }).click();
	await expect(page.getByRole('status')).toHaveText('Navigation set.');
	const inventory = nav.getByRole('list', { name: 'Inventory' }).getByRole('link');
	await expect(inventory).toHaveText(['Home', 'Items', 'Locations', 'Shopping', 'Scan']);
	await expect(prefs.getByLabel('Hide Trash')).toBeChecked();

	// a hidden page is still listed under More, which the sidebar now links to
	await nav.getByRole('link', { name: 'More', exact: true }).click();
	await expect(page.getByRole('main').getByRole('link', { name: 'Trash' })).toBeVisible();

	// the landing page
	await go(page, '/settings/appearance');
	await page.getByLabel('Start page').selectOption({ label: 'Shopping' });
	await page.getByRole('button', { name: 'Set navigation' }).click();
	await expect(page.getByRole('status')).toHaveText('Navigation set.');
	await go(page, '/');
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/shopping$`));

	// and back to the default
	await go(page, '/settings/appearance');
	await page.getByLabel('Start page').selectOption({ label: 'Dashboard' });
	await page.getByRole('button', { name: 'Set navigation' }).click();
	await expect(page.getByRole('status')).toHaveText('Navigation set.');
	await go(page, '/');
	await expect(page).toHaveURL(new RegExp(`/c/${cid}$`));
});
