import { test as base, expect, type Page } from '@playwright/test';

export type DbKind = 'sqlite' | 'postgres';

export const ADMIN = { name: 'Admin', email: 'admin@example.test', password: 'admin-password-1' };
export const PASSWORD = 'e2e-password-1';

let seq = 0;
export function uniqueEmail(prefix = 'user'): string {
	return `${prefix}-${Date.now().toString(36)}-${process.pid}-${seq++}@example.test`;
}

/** Waits until SvelteKit has hydrated the current page (set in the root layout). */
export async function ready(page: Page): Promise<void> {
	await page.locator('html[data-ready="1"]').waitFor({ state: 'attached' });
}

/** page.goto + wait for hydration. */
export async function go(page: Page, url: string) {
	const res = await page.goto(url);
	await ready(page);
	return res;
}

export async function signUp(page: Page, name = 'Tester', email = uniqueEmail()): Promise<string> {
	await go(page, '/register');
	await page.getByLabel('Name').fill(name);
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(PASSWORD);
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page).toHaveURL(/\/collections\/new$/);
	return email;
}

export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
	await go(page, '/login');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).not.toHaveURL(/\/login/);
}

/** Creates a collection from /collections/new and returns its id. */
export async function createCollection(
	page: Page,
	name: string,
	units: 'Metric' | 'Imperial (US)' = 'Metric'
): Promise<string> {
	await go(page, '/collections/new');
	await page.getByLabel('Name').fill(name);
	await page.getByLabel(units).check();
	await page.getByRole('button', { name: 'Create collection' }).click();
	await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/);
	await ready(page);
	return page.url().split('/c/')[1];
}

export async function addLocation(
	page: Page,
	cid: string,
	name: string,
	parent?: string
): Promise<string> {
	await go(page, `/c/${cid}/locations/new`);
	await page.getByLabel('Name').fill(name);
	if (parent) await page.getByLabel('Inside').selectOption({ label: parent });
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
	await ready(page);
	return page.url().split('/locations/')[1];
}

/** `dbKind` tells a test which database the server under test uses. */
export const test = base.extend<{ dbKind: DbKind }>({
	dbKind: ['sqlite', { option: true }]
});
export { expect };
