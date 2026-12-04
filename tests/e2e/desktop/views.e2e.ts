/** Saved views at desktop size: save from the items list, open from the sidebar and quick find, manage, landing page. */
import type { Page } from '@playwright/test';
import { addLocation, createCollection, expect, go, signUp, test } from '../fixtures';

async function item(page: Page, cid: string, loc: string, name: string, qty: string) {
	await go(page, `/c/${cid}/items/new?location=${loc}`);
	await page.getByLabel('Name').fill(name);
	await page.getByLabel('Quantity').fill(qty);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
}

const firstColumn = (page: Page) =>
	page.getByTestId('items-table').locator('tbody tr td:first-child a');

test('save a view, open it from the sidebar and quick find, then manage it', async ({ page }) => {
	await signUp(page, 'Views User');
	const cid = await createCollection(page, 'View home');
	const shed = await addLocation(page, cid, 'Shed');
	await item(page, cid, shed, 'Bandages', '10');
	await item(page, cid, shed, 'Candles', '1');
	await item(page, cid, shed, 'Matches', '5');

	// sort by quantity, largest first, and save that as a view
	await go(page, `/c/${cid}/items?dir=desc&sort=quantity&q=`);
	await expect(firstColumn(page)).toHaveText(['Bandages', 'Matches', 'Candles']);
	await page.getByTestId('save-view').click();
	const dialog = page.getByRole('dialog', { name: 'New view' });
	await expect(dialog).toBeVisible();
	await dialog.getByLabel('View title').fill('Most stocked');
	await dialog.getByRole('button', { name: 'Save view' }).click();
	await expect(dialog).toBeHidden();
	await expect(page.getByRole('status')).toHaveText('View added to the sidebar.');

	const nav = page.getByRole('navigation', { name: 'Main' });
	const views = nav.getByRole('list', { name: 'Views' });
	const link = views.getByRole('link', { name: 'Most stocked' });
	await expect(link).toHaveAttribute('href', `/c/${cid}/items?sort=quantity&dir=desc`);
	// saving lands on the list's canonical URL; the view is now the current entry
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/items\\?sort=quantity&dir=desc$`));
	await expect(link).toHaveAttribute('aria-current', 'page');
	// any URL that means the same list matches too
	await go(page, `/c/${cid}/items?q=&sort=quantity&dir=desc&kits=0`);
	await expect(link).toHaveAttribute('aria-current', 'page');
	await expect(nav.getByRole('link', { name: 'Items', exact: true })).not.toHaveAttribute(
		'aria-current'
	);

	// from the unfiltered list, the sidebar link applies the filters
	await go(page, `/c/${cid}/items`);
	await expect(link).not.toHaveAttribute('aria-current');
	await expect(nav.getByRole('link', { name: 'Items', exact: true })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await link.click();
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/items\\?sort=quantity&dir=desc$`));
	await expect(firstColumn(page)).toHaveText(['Bandages', 'Matches', 'Candles']);
	await expect(link).toHaveAttribute('aria-current', 'page');

	// quick find lists the view, before the actions
	await go(page, `/c/${cid}`);
	await page.keyboard.press('Control+k');
	const palette = page.getByRole('dialog', { name: 'Quick find' });
	await expect(palette.getByRole('group', { name: 'Views' })).toContainText('Most stocked');
	await page.getByRole('combobox', { name: 'Jump to' }).fill('most stock');
	await expect(palette.getByRole('option').first()).toHaveText('Most stocked');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/items\\?sort=quantity&dir=desc$`));

	// a second view, then change titles and order on the appearance page
	await go(page, `/c/${cid}/items?q=candles`);
	await page.getByTestId('save-view').click();
	await page.getByLabel('View title').fill('Candle check');
	await page.getByRole('dialog').getByRole('button', { name: 'Save view' }).click();
	await expect(views.getByRole('link')).toHaveText(['Most stocked', 'Candle check']);

	await go(page, '/settings/appearance');
	const manage = page.getByTestId('views-manage');
	await manage.getByLabel('Title of Most stocked', { exact: true }).fill('Big stock');
	await manage.getByRole('button', { name: 'Change title of Most stocked' }).click();
	await expect(page.getByRole('status')).toHaveText('Views changed.');
	await expect(views.getByRole('link')).toHaveText(['Big stock', 'Candle check']);
	await manage.getByRole('button', { name: 'Move Candle check up' }).click();
	await expect(views.getByRole('link')).toHaveText(['Candle check', 'Big stock']);

	// a view as the landing page; once it is deleted, the dashboard again
	await page.getByLabel('Start page').selectOption({ label: 'Candle check' });
	await page.getByRole('button', { name: 'Set navigation' }).click();
	await expect(page.getByRole('status')).toHaveText('Navigation set.');
	await go(page, '/');
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/items\\?q=candles$`));
	await expect(firstColumn(page)).toHaveText(['Candles']);

	await go(page, '/settings/appearance');
	await manage.getByRole('button', { name: 'Delete Candle check' }).click();
	await expect(views.getByRole('link')).toHaveText(['Big stock']);
	await go(page, '/');
	await expect(page).toHaveURL(new RegExp(`/c/${cid}$`));
});
