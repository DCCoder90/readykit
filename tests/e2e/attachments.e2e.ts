import fs from 'node:fs';
import path from 'node:path';
import { addLocation, createCollection, expect, go, signUp, test } from './fixtures';

const heic = path.resolve('tests/fixtures/images/sample.heic');

test('HEIC photo is converted to JPEG in the browser before upload', async ({ page }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Photos');
	await addLocation(page, cid, 'Hall closet');

	await page.getByLabel('Add photos or files').setInputFiles(heic);
	const img = page.locator('img[src*="/files/"]').first();
	await expect(img).toBeVisible({ timeout: 30_000 });

	// stored as a JPEG named .jpg (the server itself refuses HEIC, see the next assertion)
	const src = (await img.getAttribute('src')) as string;
	const res = await page.request.get(src.replace('?v=thumb', ''));
	expect(res.headers()['content-type']).toBe('image/jpeg');
	expect(res.headers()['content-disposition']).toContain('filename="sample.jpg"');
	const body = await res.body();
	expect([body[0], body[1], body[2]]).toEqual([0xff, 0xd8, 0xff]);
	// thumbnail decodes in the browser
	expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
	await expect(page.getByText('Main photo')).toBeVisible();

	// posting the raw HEIC directly (bypassing the browser conversion) is refused
	const locationId = page.url().split('/locations/')[1];
	const raw = await page.request.post(`/c/${cid}/attachments`, {
		headers: { origin: new URL(page.url()).origin },
		multipart: {
			owner_type: 'location',
			owner_id: locationId,
			file: { name: 'sample.heic', mimeType: 'image/heic', buffer: fs.readFileSync(heic) }
		}
	});
	expect(raw.status()).toBe(415);
});

test('disallowed file types are rejected with a message', async ({ page }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Files');
	await addLocation(page, cid, 'Desk');
	await page.getByLabel('Add photos or files').setInputFiles({
		name: 'script.html',
		mimeType: 'text/html',
		buffer: Buffer.from('<html><script>alert(1)</script></html>')
	});
	await expect(page.getByRole('alert')).toContainText("That file type isn't allowed.");
});

test('files over 512 KB upload; oversized form posts are refused', async ({ page, baseURL }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Big files');
	const loc = await addLocation(page, cid, 'Shelf');
	await page.getByLabel('Add photos or files').setInputFiles({
		name: 'generator-manual.txt',
		mimeType: 'text/plain',
		buffer: Buffer.alloc(1536 * 1024, 'a')
	});
	await expect(page.getByRole('link', { name: 'generator-manual.txt' })).toBeVisible();
	await expect(page.getByText('1.5 MB')).toBeVisible();

	const r = await page.request.post(`/c/${cid}/locations/${loc}?/delete`, {
		headers: { 'content-type': 'application/x-www-form-urlencoded', origin: baseURL as string },
		data: 'x='.concat('y'.repeat(2 * 1024 * 1024))
	});
	expect(r.status()).toBe(413);
	// the location was not deleted
	await go(page, `/c/${cid}/locations/${loc}`);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shelf');
});
