import { createCollection, expect, go, signUp, test } from './fixtures';
import type { Page } from '@playwright/test';

async function newItem(
	page: Page,
	cid: string,
	name: string,
	opts: { kit?: string; quantity?: string; isKit?: boolean; template?: string } = {}
) {
	await go(page, `/c/${cid}/items/new${opts.kit ? `?kit=${opts.kit}` : ''}`);
	await page.getByLabel('Name').fill(name);
	if (opts.kit) await page.getByLabel('Inside a kit').check();
	if (opts.kit) await page.getByLabel('Kit', { exact: true }).selectOption(opts.kit);
	if (opts.quantity) await page.getByLabel('Quantity').fill(opts.quantity);
	if (opts.isKit) {
		await page.getByLabel('This is a kit (holds other items)').check();
		if (opts.template) await page.getByLabel('Kit template').selectOption({ label: opts.template });
	}
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
	return page.url().split('/items/')[1];
}

test('kit with a template: checklist, status, dashboard', async ({ page }) => {
	await signUp(page, 'Kit Builder');
	const cid = await createCollection(page, 'Kits');

	await go(page, `/c/${cid}/templates/new`);
	await page.getByLabel('Name', { exact: true }).fill('Kid go bag');
	const lines = page.getByTestId('template-line');
	await lines.nth(0).getByLabel('Line').fill('Flashlight');
	await lines.nth(0).getByLabel('Required').fill('1');
	await lines.nth(0).getByLabel('Name contains').fill('flashlight');
	await lines.nth(1).getByLabel('Line').fill('Water pouches');
	await lines.nth(1).getByLabel('Required').fill('2');
	await lines.nth(1).getByLabel('Name contains').fill('water');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kid go bag');

	const kit = await newItem(page, cid, 'Blue backpack', { isKit: true, template: 'Kid go bag' });
	await expect(page.getByTestId('kit-status')).toHaveText('Incomplete');
	await go(page, `/c/${cid}`);
	await expect(page.getByTestId('dash-kits')).toContainText('Blue backpack');

	await newItem(page, cid, 'Mini flashlight', { kit, quantity: '1' });
	await newItem(page, cid, 'Water pouch', { kit, quantity: '1' });
	await go(page, `/c/${cid}/items/${kit}`);
	const checklist = page.getByTestId('kit-lines');
	await expect(checklist).toContainText('✓ Flashlight');
	await expect(checklist).toContainText('✗ Water pouches');
	await expect(checklist).toContainText('1 / 2');
	await expect(page.getByTestId('kit-status')).toHaveText('Incomplete');

	await newItem(page, cid, 'Water pouch 2', { kit, quantity: '1' });
	await go(page, `/c/${cid}/items/${kit}`);
	await expect(page.getByTestId('kit-status')).toHaveText('OK');
	await expect(page.getByTestId('kit-lines')).toContainText('✓ Water pouches');
	await go(page, `/c/${cid}`);
	await expect(page.getByTestId('all-clear')).toBeVisible();
});

test('a kit without a template: set minimums, run low, see it short', async ({ page }) => {
	await signUp(page, 'Kit Minimums');
	const cid = await createCollection(page, 'Minimums');
	const kit = await newItem(page, cid, 'Hiking bag', { isKit: true });
	const gauze = await newItem(page, cid, 'Trail mix', { kit, quantity: '4' });
	await newItem(page, cid, 'Pocket knife', { kit, quantity: '1' });

	await go(page, `/c/${cid}/items/${kit}`);
	await expect(page.getByTestId('kit-no-min')).toHaveText(
		'2 items have no minimum, so they are not checked.'
	);
	await page.getByRole('button', { name: 'Set minimums to current counts' }).click();
	await expect(page.getByTestId('minimums-done')).toHaveText('Set minimums on 2 items.');
	await expect(page.getByTestId('kit-at-min')).toContainText(
		'All 2 items are at or above their minimum.'
	);
	await expect(page.getByTestId('kit-no-min')).toHaveCount(0);
	await expect(page.getByTestId('kit-status')).toHaveText('OK');

	// one pad used: the count drops below the minimum
	await go(page, `/c/${cid}/items/${gauze}/edit`);
	await page.getByLabel('Quantity').fill('3');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trail mix');

	await go(page, `/c/${cid}/items/${kit}`);
	await expect(page.getByTestId('kit-status')).toHaveText('Incomplete');
	await expect(page.getByTestId('kit-short')).toContainText('Trail mix');
	await expect(page.getByTestId('kit-short')).toContainText('3 of 4');
	await go(page, `/c/${cid}`);
	await expect(page.getByTestId('dash-kits')).toContainText('Hiking bag');
});
