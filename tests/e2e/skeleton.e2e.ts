import { expect, test } from './fixtures';

test('pages render translated text from the message catalog', async ({ page }) => {
	await page.goto('/login');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
	await expect(page).toHaveTitle('Sign in · readykit');
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('health endpoint reports the database under test', async ({ request, dbKind }) => {
	const res = await request.get('/healthz');
	expect(res.ok()).toBe(true);
	expect(await res.json()).toEqual({ status: 'ok', db: dbKind });
});
