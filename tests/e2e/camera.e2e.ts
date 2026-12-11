import { addLocation, createCollection, expect, signUp, test } from './fixtures';

// Chromium's fake camera (a moving test pattern) with the permission prompt answered "allow"
test.use({
	launchOptions: {
		args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
	},
	permissions: ['camera']
});

test('take several photos in the app without leaving the page', async ({ page }) => {
	await signUp(page);
	const cid = await createCollection(page, 'Camera');
	await addLocation(page, cid, 'Shed');
	await page.locator('html[data-ready="1"]').waitFor({ state: 'attached' });
	const here = page.url();

	// the general picker never forces the camera (it would hide the photo library, issue #4)
	await expect(page.getByLabel('Add photos or files')).not.toHaveAttribute('capture');

	await page.getByTestId('take-photo').click();
	const camera = page.getByTestId('camera');
	await expect(camera).toBeVisible();
	const shutter = camera.getByRole('button', { name: 'Take photo' });
	await expect(shutter).toBeEnabled({ timeout: 15_000 });
	await shutter.click();
	await expect(camera.getByTestId('camera-count')).toContainText('1 taken');
	await shutter.click();
	await expect(camera.getByTestId('camera-count')).toContainText('2 taken');
	await camera.getByRole('button', { name: 'Done' }).click();
	await expect(camera).toBeHidden();

	await expect(page.getByRole('listitem').filter({ hasText: /photo-.*\.jpg/ })).toHaveCount(2, {
		timeout: 30_000
	});
	expect(page.url()).toBe(here);
	// the camera is released when the dialog closes
	expect(
		await page.evaluate(
			() => document.querySelector<HTMLVideoElement>('dialog video')?.srcObject ?? null
		)
	).toBeNull();
});

test('without camera access, Take photo opens the phone camera app instead', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
	});
	await signUp(page);
	const cid = await createCollection(page, 'Camera app');
	await addLocation(page, cid, 'Garage');
	await page.locator('html[data-ready="1"]').waitFor({ state: 'attached' });

	const input = page.getByTestId('take-photo').locator('input[type=file]');
	await expect(input).toHaveAttribute('capture', 'environment');
	await input.setInputFiles('tests/fixtures/images/sample.heic');
	await expect(page.locator('img[src*="/files/"]').first()).toBeVisible({ timeout: 30_000 });
	await expect(page.getByText('sample.jpg')).toBeVisible();
});
