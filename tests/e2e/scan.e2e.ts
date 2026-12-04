/** Barcodes: item barcodes, scanning by typed code and from a photo, and QR label sheets. */
import QRCode from 'qrcode';
import { addLocation, createCollection, expect, go, signUp, test } from './fixtures';

test('barcodes: add on an item, scan finds it, unknown codes create or attach', async ({
	page
}) => {
	await signUp(page);
	const cid = await createCollection(page, 'Scan home');
	await go(page, `/c/${cid}/items/new`);
	await page.getByLabel('Name').fill('Black beans');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Black beans');
	const beans = page.url().split('/items/')[1];
	await page.getByPlaceholder('Barcode').fill('4006381333931');
	await page.getByRole('button', { name: 'Add barcode' }).click();
	await expect(page.getByTestId('barcodes')).toContainText('4006381333931');

	// a known code opens the item
	await go(page, `/c/${cid}/scan`);
	await page.getByPlaceholder('…or type the code').fill('4006381333931');
	await page.getByRole('button', { name: 'Look up' }).click();
	await expect(page).toHaveURL(new RegExp(`/items/${beans}\\?scanned=`));
	await expect(page.getByRole('status')).toContainText('Scanned 4006381333931.');

	// an unknown code: Open Food Facts is off by default, so nothing is looked up
	await go(page, `/c/${cid}/scan?code=012345678905`);
	const result = page.getByTestId('scan-result');
	await expect(result).toContainText('Nothing in this collection has 012345678905.');
	await expect(page.getByTestId('off-hint')).toHaveCount(0);
	await expect(result).not.toContainText('Open Food Facts');
	await result.getByRole('link', { name: 'Create an item with this code' }).click();
	await expect(page.getByText('Barcode 012345678905 will be added to this item.')).toBeVisible();
	await page.getByLabel('Name').fill('Rice');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByTestId('barcodes')).toContainText('012345678905');

	// ...or attach it to an item that already exists
	await go(page, `/c/${cid}/scan?code=CASE-7`);
	await page.getByLabel('…or add the code to an item you already have').selectOption({
		label: 'Black beans'
	});
	await page.getByRole('button', { name: 'Add to item' }).click();
	await expect(page).toHaveURL(new RegExp(`/items/${beans}$`));
	await expect(page.getByTestId('barcodes')).toContainText('CASE-7');
	await page.getByRole('button', { name: 'Remove barcode CASE-7' }).click();
	await expect(page.getByTestId('barcodes')).not.toContainText('CASE-7');
});

test('scanning a photo works offline from the CDN: the decoder is served by readykit', async ({
	page
}) => {
	const foreign: string[] = [];
	page.on('request', (r) => {
		const host = new URL(r.url()).hostname;
		if (!['localhost', '127.0.0.1'].includes(host)) foreign.push(r.url());
	});
	await signUp(page);
	const cid = await createCollection(page, 'Photo scan');
	await go(page, `/c/${cid}/scan`);
	const png = await QRCode.toBuffer('RK-PHOTO-1', { width: 300, margin: 2 });
	await page
		.getByTestId('scanner')
		.locator('input[type=file]')
		.setInputFiles({ name: 'code.png', mimeType: 'image/png', buffer: png });
	await expect(page).toHaveURL(/\/scan\?code=RK-PHOTO-1$/);
	await expect(page.getByTestId('scan-result')).toContainText(
		'Nothing in this collection has RK-PHOTO-1.'
	);
	expect(foreign).toEqual([]);
});

test('QR label sheet: a PDF for chosen locations, members only', async ({ page, browser }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Label home');
	await addLocation(page, cid, 'Garage');
	await addLocation(page, cid, 'Pantry');
	await go(page, `/c/${cid}/more`);
	await page.getByRole('link', { name: 'QR labels' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('QR labels');
	await expect(page.getByLabel('Garage')).toBeChecked();
	const res = await page.request.get(`/c/${cid}/labels.pdf?paper=a4`);
	expect(res.status()).toBe(200);
	expect(res.headers()['content-type']).toBe('application/pdf');
	expect((await res.body()).subarray(0, 5).toString()).toBe('%PDF-');

	const stranger = await browser.newPage();
	try {
		await signUp(stranger);
		const r = await stranger.request.get(`/c/${cid}/labels.pdf`);
		expect(r.status()).toBe(404);
	} finally {
		await stranger.close();
	}
});
