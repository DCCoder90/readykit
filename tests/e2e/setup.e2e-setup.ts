import { ADMIN, expect, go, test } from './fixtures';

/** First account becomes the instance admin; it then opens registration for the other tests. */
test('first user becomes admin and opens registration', async ({ page }) => {
	await go(page, '/');
	await expect(page).toHaveURL(/\/register$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Set up readykit');
	await page.getByLabel('Name').fill(ADMIN.name);
	await page.getByLabel('Email').fill(ADMIN.email);
	await page.getByLabel('Password').fill(ADMIN.password);
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page).toHaveURL(/\/collections\/new$/);

	await go(page, '/admin');
	await page.getByLabel('Allow anyone to create an account').check();
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('status')).toHaveText('Saved.');
});
