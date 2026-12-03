import { expect, test } from './fixtures';

test('home page renders translated text from the message catalog', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome to readykit');
	await expect(page).toHaveTitle('readykit');
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('health endpoint reports the database under test', async ({ request, dbKind }) => {
	const res = await request.get('/healthz');
	expect(res.ok()).toBe(true);
	expect(await res.json()).toEqual({ status: 'ok', db: dbKind });
});
