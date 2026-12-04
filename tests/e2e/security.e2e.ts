import {
	addLocation,
	createCollection,
	expect,
	go,
	PASSWORD,
	signUp,
	test,
	uniqueEmail
} from './fixtures';
import path from 'node:path';

test('unauthenticated visitors are sent to sign in', async ({ page, request }) => {
	await go(page, '/c/00000000-0000-0000-0000-000000000000/items');
	await expect(page).toHaveURL(/\/login\?next=/);
	const res = await request.get('/c/00000000-0000-0000-0000-000000000000/files/x', {
		maxRedirects: 0
	});
	expect(res.status()).toBe(303);
});

test('wrong password is rejected; the right one signs in', async ({ page }) => {
	const email = await signUp(page);
	await page.context().clearCookies();
	await go(page, '/login');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill('not-the-password');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toContainText('Wrong email or password.');
	// the email is kept; the right password signs in (regression: the form once blanked the email)
	await expect(page.getByLabel('Email')).toHaveValue(email);
	await page.getByLabel('Password').fill(PASSWORD);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/collections/);
	await go(page, '/login');
	await expect(page).not.toHaveURL(/\/login/);
});

test('non-members get 404 on pages, files and form actions', async ({ browser }) => {
	const a = await browser.newPage();
	await signUp(a, 'Alice');
	const cid = await createCollection(a, 'Alice home');
	const loc = await addLocation(a, cid, 'Pantry');
	await a
		.getByLabel('Add photos or files')
		.setInputFiles(path.resolve('tests/fixtures/images/sample.heic'));
	await expect(a.locator('img[src*="/files/"]').first()).toBeVisible({ timeout: 30_000 });
	const fileUrl = (await a.locator('img[src*="/files/"]').first().getAttribute('src')) as string;

	const b = await browser.newPage();
	await signUp(b, 'Mallory');
	for (const url of [
		`/c/${cid}`,
		`/c/${cid}/locations/${loc}`,
		`/c/${cid}/items`,
		`/c/${cid}/trash`,
		fileUrl
	]) {
		const res = await b.goto(url);
		expect(res?.status(), url).toBe(404);
	}
	const post = await b.request.post(`/c/${cid}/locations/${loc}?/delete`, {
		headers: { origin: new URL(b.url()).origin },
		form: {}
	});
	expect(post.status()).toBe(404);
	await a.reload();
	await expect(a.getByRole('heading', { level: 1 })).toHaveText('Pantry');
	await a.close();
	await b.close();
});

test('viewers can read but not change', async ({ browser }) => {
	const viewerEmail = uniqueEmail('viewer');
	const v = await browser.newPage();
	await signUp(v, 'Victor', viewerEmail);

	const o = await browser.newPage();
	await signUp(o, 'Olivia');
	const cid = await createCollection(o, 'Shared');
	const loc = await addLocation(o, cid, 'Basement');
	await go(o, `/c/${cid}/settings`);
	await o.getByLabel('Email').fill(viewerEmail);
	await o.getByLabel('Role', { exact: true }).last().selectOption('viewer');
	await o.getByRole('button', { name: 'Add member' }).click();
	await expect(o.getByTestId('members')).toContainText('Victor');

	// the viewer is still signed in from sign-up
	await go(v, `/c/${cid}/locations/${loc}`);
	await expect(v.getByRole('heading', { level: 1 })).toHaveText('Basement');
	await expect(v.getByRole('button', { name: 'Delete location' })).toHaveCount(0);
	await expect(v.getByRole('link', { name: 'Edit' })).toHaveCount(0);
	await expect(v.getByLabel('Add photos or files')).toHaveCount(0);
	const post = await v.request.post(`/c/${cid}/locations/${loc}?/delete`, {
		headers: { origin: new URL(v.url()).origin },
		form: {}
	});
	expect(post.status()).toBe(403);
	const settings = await v.goto(`/c/${cid}/settings`);
	expect(settings?.status()).toBe(403);
	await o.close();
	await v.close();
});

test('signing out ends the session', async ({ page }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Signed out');
	await go(page, `/c/${cid}/more`);
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL(/\/login$/);
	await go(page, `/c/${cid}`);
	await expect(page).toHaveURL(/\/login\?next=/);
});
