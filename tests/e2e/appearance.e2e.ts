/** Per-user appearance prefs: chosen once, rendered by the server on every page (no flash). */
import { expect, go, signUp, test } from './fixtures';

test('a dark theme and custom accent persist and are rendered by the server', async ({ page }) => {
	await signUp(page, 'Theme Picker');
	await go(page, '/settings');
	await page.getByRole('link', { name: 'Appearance' }).click();
	await expect(page).toHaveURL(/\/settings\/appearance$/);
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');

	await page.getByLabel('Dark').check();
	await page.getByLabel('Compact').check();
	await page.getByLabel('Ocean').check();
	await page.getByRole('button', { name: 'Apply' }).click();
	await expect(page.getByRole('status')).toHaveText('Appearance applied.');
	// applied right away, without a reload
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');

	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.getByLabel('Dark')).toBeChecked();
	await expect(page.getByLabel('Ocean')).toBeChecked();

	// the server's HTML already carries the theme (no flash of the light theme)
	const html = await (await page.request.get('/settings')).text();
	expect(html).toMatch(/<html[^>]*data-theme="dark"/);
	expect(html).toMatch(/<html[^>]*data-density="compact"/);
	expect(html).toContain('--accent-l:#1d4f91;--accent-d:#7fb2f0');
	const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
	expect(bg).toBe('rgb(20, 21, 19)');

	// a custom colour
	await go(page, '/settings/appearance');
	await page.getByLabel('Pick a custom colour').fill('#aa3366');
	await expect(page.getByLabel('Custom colour', { exact: true })).toBeChecked();
	await page.getByRole('button', { name: 'Apply' }).click();
	await expect(page.getByRole('status')).toHaveText('Appearance applied.');
	const again = await (await page.request.get('/settings')).text();
	expect(again).toMatch(/--accent-l:#[0-9a-f]{6};--accent-d:#[0-9a-f]{6}/);
	expect(again).toContain('--accent-l:#aa3366');

	// the static offline page uses the mirrored prefs
	await go(page, '/offline');
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('without a session the defaults are rendered', async ({ request }) => {
	const html = await (await request.get('/login')).text();
	expect(html).toMatch(/<html[^>]*data-theme="system"/);
	expect(html).toMatch(/<html[^>]*data-density="comfortable"/);
	expect(html).not.toContain('%rk.');
	const offline = await (await request.get('/offline')).text();
	expect(offline).toMatch(/<html[^>]*data-theme="system"/);
	expect(offline).not.toContain('%rk.');
});
