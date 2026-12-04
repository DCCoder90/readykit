/** The command palette at desktop size: Ctrl+K, barcode lookup, keyboard selection, page jumps. */
import type { Page } from '@playwright/test';
import { createCollection, expect, go, signUp, test } from '../fixtures';

const palette = (page: Page) => page.getByRole('dialog', { name: 'Quick find' });
const box = (page: Page) => page.getByRole('combobox', { name: 'Jump to' });

test('Ctrl+K finds an item by barcode and Enter opens it', async ({ page }) => {
	await signUp(page, 'Palette User');
	const cid = await createCollection(page, 'Palette home');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Black beans');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Black beans');
	const beans = page.url().split('/items/')[1];
	await page.getByPlaceholder('Barcode').fill('4006381333931');
	await page.getByRole('button', { name: 'Add barcode' }).click();
	await expect(page.getByTestId('barcodes')).toContainText('4006381333931');

	await go(page, `/c/${cid}`);
	await expect(palette(page)).toBeHidden();
	await page.keyboard.press('Control+k');
	await expect(palette(page)).toBeVisible();
	await expect(box(page)).toBeFocused();
	await box(page).fill('4006381333931');
	const first = palette(page).getByRole('option').first();
	await expect(first).toContainText('Black beans');
	await expect(first).toContainText('Barcode match');
	await expect(first).toHaveAttribute('aria-selected', 'true');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/items/${beans}$`));
	await expect(palette(page)).toBeHidden();

	// Ctrl+Enter opens the full items list for the query
	await page.keyboard.press('Control+k');
	await box(page).fill('beans');
	await expect(palette(page).getByRole('option').first()).toContainText('Black beans');
	await page.keyboard.press('Control+Enter');
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/items\\?q=beans$`));
});

test('arrow keys move the active option; Esc closes and returns focus', async ({ page }) => {
	await signUp(page, 'Arrow User');
	const cid = await createCollection(page, 'Arrow home');

	// the top-bar trigger opens the palette instead of following its link
	const trigger = page.getByRole('link', { name: 'Quick find' });
	await trigger.click();
	await expect(palette(page)).toBeVisible();
	await expect(page).toHaveURL(new RegExp(`/c/${cid}$`));
	const options = palette(page).getByRole('option');
	const count = await options.count();
	expect(count).toBeGreaterThan(5);
	const activeIs = (i: number) =>
		expect(box(page)).toHaveAttribute('aria-activedescendant', `palette-opt-${i}`);

	await activeIs(0);
	await expect(options.nth(0)).toHaveText('New item');
	await page.keyboard.press('ArrowDown');
	await activeIs(1);
	await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
	await expect(options.nth(0)).toHaveAttribute('aria-selected', 'false');
	await page.keyboard.press('End');
	await activeIs(count - 1);
	await page.keyboard.press('ArrowDown');
	await activeIs(0);
	await page.keyboard.press('ArrowUp');
	await activeIs(count - 1);
	await page.keyboard.press('Home');
	await activeIs(0);

	await page.keyboard.press('Escape');
	await expect(palette(page)).toBeHidden();
	await expect(trigger).toBeFocused();

	// "/" opens it too (but not while typing in a field); a page jump by name
	await page.keyboard.press('/');
	await expect(palette(page)).toBeVisible();
	await box(page).fill('shop');
	await expect(palette(page).getByRole('option')).toHaveText(['Shopping']);
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(new RegExp(`/c/${cid}/shopping$`));
});
