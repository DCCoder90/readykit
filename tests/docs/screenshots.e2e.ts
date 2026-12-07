/**
 * Documentation screenshots (`npm run docs:screenshots`): seeds a made-up household through the
 * REST API and captures pages into docs/images. Not part of the gate. All data here is invented.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { APIRequestContext, Page } from '@playwright/test';
import { expect, go, test } from '../e2e/fixtures';

const OUT = path.resolve('docs/images');
const day = (offset: number) =>
	new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** Saves a PNG, after fonts and charts have settled. */
async function shot(page: Page, name: string, fullPage = false) {
	await page.evaluate(() => document.fonts.ready);
	await page.waitForTimeout(400);
	await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
}

async function setTheme(page: Page, theme: 'light' | 'dark') {
	await page.emulateMedia({ colorScheme: theme });
}

type Json = Record<string, unknown>;

/** Everything the screenshots need, created through the API like any client would. */
async function seed(request: APIRequestContext, key: string, cid: string) {
	const auth = { authorization: `Bearer ${key}` };
	const base = `/api/v1/collections/${cid}`;
	const post = async (url: string, data: Json) => {
		const r = await request.post(`${base}${url}`, { headers: auth, data });
		expect(r.ok(), `${url}: ${await r.text()}`).toBe(true);
		return (await r.json()) as Json;
	};
	const item = async (data: Json) =>
		((await post('/items', { create_missing: true, ...data })) as { item: { id: string } }).item.id;
	const batch = (id: string, quantity: number, expiry: string) =>
		post(`/items/${id}/batches`, { quantity, printed_expiry: expiry, acquired_on: day(-200) });

	// pantry and water
	const beans = await item({
		name: 'Canned black beans',
		location: 'House / Basement / Pantry shelf',
		category: 'Food',
		tracking: 'batched',
		unit: 'ea',
		consumable: true,
		min_quantity: 12
	});
	await batch(beans, 6, day(21));
	await batch(beans, 12, day(400));
	const rice = await item({
		name: 'White rice, 10 lb bag',
		location: 'House / Basement / Pantry shelf',
		category: 'Food',
		tracking: 'batched',
		unit: 'ea',
		consumable: true
	});
	await batch(rice, 3, day(700));
	const oats = await item({
		name: 'Rolled oats',
		location: 'House / Basement / Pantry shelf',
		category: 'Food',
		tracking: 'batched',
		unit: 'ea',
		consumable: true
	});
	await batch(oats, 2, day(-5));
	await item({
		name: 'Peanut butter',
		location: 'House / Basement / Pantry shelf',
		category: 'Food',
		quantity: 2,
		min_quantity: 4,
		consumable: true
	});
	for (const [name, qty, size] of [
		['Water jug 5 gal', 6, 5],
		['Water bottles 1 gal', 6, 1]
	] as const)
		await item({
			name,
			location: 'House / Basement / Water rack',
			category: 'Water',
			quantity: qty,
			size_amount: size,
			size_unit: 'gal',
			consumable: true
		});
	await item({
		name: 'Water filter cartridges',
		location: 'House / Basement / Water rack',
		category: 'Water',
		quantity: 1,
		min_quantity: 2,
		consumable: true,
		restock_flag: true
	});

	// power and light
	await item({
		name: 'AA batteries',
		location: 'House / Garage / Tool wall',
		category: 'Power',
		quantity: 18,
		min_quantity: 24,
		consumable: true
	});
	await item({
		name: 'Portable power station',
		location: 'House / Garage / Tool wall',
		category: 'Power',
		quantity: 1
	});
	await item({
		name: 'Camp stove',
		location: 'House / Garage / Camping bin',
		category: 'Cooking',
		quantity: 1
	});
	await item({
		name: 'Propane canister 1 lb',
		location: 'House / Garage / Camping bin',
		category: 'Cooking',
		quantity: 4,
		consumable: true
	});

	// safety equipment with checks
	const ext = await item({
		name: 'Fire extinguisher, kitchen',
		location: 'House / Kitchen',
		quantity: 1,
		category: 'Safety'
	});
	const smoke = await item({
		name: 'Smoke alarms',
		location: 'House',
		category: 'Safety',
		quantity: 5
	});
	const gen = await item({
		name: 'Generator',
		location: 'House / Garage',
		category: 'Power',
		quantity: 1
	});
	const point = async (id: string, name: string, months: number, lastDone: string) => {
		const p = (await post(`/items/${id}/points`, {
			name,
			interval_value: months,
			interval_unit: 'months'
		})) as { point: { id: string } };
		await post(`/points/${p.point.id}/inspections`, { result: 'ok', performed_on: lastDone });
	};
	await point(ext, 'Check pressure gauge', 1, day(-45));
	await point(smoke, 'Press test', 6, day(-170));
	await point(gen, 'Run under load', 3, day(-20));

	// kits
	const goBag = await item({
		name: 'Go bag',
		location: 'House / Hall closet',
		category: 'Kits',
		is_kit: true,
		quantity: 1
	});
	for (const [name, qty, cat] of [
		['Headlamp', 1, 'Power'],
		['Emergency blankets', 4, 'Shelter'],
		['Water pouches', 12, 'Water'],
		['Energy bars', 10, 'Food'],
		['Multi-tool', 1, 'Tools'],
		['Rain poncho', 2, 'Shelter']
	] as const)
		await item({
			name,
			in_kit: 'Go bag',
			category: cat,
			quantity: qty,
			consumable: cat !== 'Tools' && cat !== 'Power'
		});
	await post(`/items/${goBag}/minimums`, {});
	await item({
		name: 'First aid kit',
		location: 'House / Garage',
		category: 'Kits',
		is_kit: true,
		quantity: 1
	});
	for (const [name, qty] of [
		['Adhesive bandages', 30],
		['Gauze rolls', 4],
		['Medical tape', 2],
		['Antiseptic wipes', 20]
	] as const)
		await item({
			name,
			in_kit: 'First aid kit',
			category: 'First aid',
			quantity: qty,
			consumable: true
		});
	const fak = (
		(await (await request.get(`${base}/kits`, { headers: auth })).json()) as {
			kits: { id: string; name: string }[];
		}
	).kits.find((k) => k.name === 'First aid kit');
	if (fak) await post(`/items/${fak.id}/minimums`, {});
	// one thing used since: the first aid kit is now short
	const items = (await (await request.get(`${base}/items?q=Gauze`, { headers: auth })).json()) as {
		items: { id: string }[];
	};
	await request.patch(`${base}/items/${items.items[0].id}`, {
		headers: auth,
		data: { quantity: 1 }
	});

	// some use over the last weeks, for the usage chart
	const bars = (
		(await (await request.get(`${base}/items?q=AA+batteries`, { headers: auth })).json()) as {
			items: { id: string }[];
		}
	).items[0].id;
	for (const q of [4, 2]) await post(`/items/${bars}/use`, { quantity: q, reason: 'trip' });
	await post('/shopping', { text: 'Lantern mantles', quantity: 2 });
	return { goBag };
}

test('documentation screenshots', async ({ page, browser }) => {
	test.setTimeout(300_000);
	fs.mkdirSync(OUT, { recursive: true });

	// the first account sets readykit up
	await go(page, '/');
	await page.getByLabel('Name').fill('Sam Example');
	await page.getByLabel('Email').fill('sam@example.com');
	await page.getByLabel('Password').fill('docs-password-1');
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page).toHaveURL(/\/collections\/new$/);
	await page.getByLabel('Name').fill('Our household');
	await page.getByLabel('Imperial (US)').check();
	await page.getByRole('button', { name: 'Create collection' }).click();
	await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/);
	const cid = page.url().split('/c/')[1];

	await go(page, '/settings');
	await page
		.getByLabel('Collection', { exact: true })
		.selectOption({ label: 'All my collections' });
	await page.locator('#t-name').fill('docs');
	await page.getByLabel('Access').selectOption({ label: 'Read and write' });
	await page.getByRole('button', { name: 'Create token' }).click();
	const key = await page.getByTestId('new-token').inputValue();
	const { goBag } = await seed(page.request, key, cid);

	// a pinned water group
	await go(page, `/c/${cid}/groups/new`);
	await page.getByLabel('Name', { exact: true }).fill('Drinking water');
	await page.getByLabel('Show totals in').selectOption('gal');
	await page.getByLabel(/^Target/).fill('42');
	await page.getByLabel(/^Daily need/).fill('3');
	await page.getByLabel('Pin to the dashboard').check();
	await page.getByRole('button', { name: 'Save' }).click();
	for (const name of ['Water jug 5 gal', 'Water bottles 1 gal']) {
		await page.getByLabel('Add to group').selectOption({ label: name });
		await page.getByRole('button', { name: 'Add to group' }).click();
		await expect(page.getByText(name, { exact: true })).toBeVisible();
	}

	// desktop
	await page.setViewportSize({ width: 1440, height: 900 });
	for (const theme of ['light', 'dark'] as const) {
		await setTheme(page, theme);
		await go(page, `/c/${cid}`);
		await shot(page, `desktop-dashboard-${theme}`);
	}
	await setTheme(page, 'light');
	await go(page, `/c/${cid}/items`);
	await shot(page, 'desktop-items-light');
	const fak =
		(await page.getByRole('link', { name: 'First aid kit' }).first().getAttribute('href')) ?? '';
	await go(page, fak);
	await shot(page, 'desktop-kit-light');
	await go(page, `/c/${cid}/items?q=black+beans`);
	await page.getByRole('link', { name: 'Canned black beans' }).first().click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Canned black beans');
	await shot(page, 'desktop-item-light');
	await go(page, `/c/${cid}/items?q=extinguisher`);
	await page.getByRole('link', { name: 'Fire extinguisher, kitchen' }).first().click();
	await page.getByRole('link', { name: 'Inspect', exact: true }).first().click();
	await shot(page, 'desktop-inspect-light');
	await go(page, `/c/${cid}/items/import`);
	await page
		.getByLabel('Or paste CSV')
		.fill(
			'name,location,category,quantity,min_quantity,consumable\n' +
				'Canned black beans,House / Basement / Pantry shelf,Food,,,\n' +
				'Canned peaches,House / Basement / Pantry shelf,Food,8,6,yes\n' +
				'Lantern,House / Garage / Camping bin,Power,2,,no\n' +
				'Hand warmers,Car / Trunk,Shelter,10,10,yes\n'
		);
	await page.getByRole('button', { name: 'Preview' }).click();
	await expect(page.getByTestId('import-plan')).toBeVisible();
	await shot(page, 'desktop-import-light');

	// phone
	const phone = await browser.newContext({
		viewport: { width: 390, height: 844 },
		deviceScaleFactor: 2,
		isMobile: true,
		hasTouch: true,
		storageState: await page.context().storageState()
	});
	const p = await phone.newPage();
	await go(p, `/c/${cid}`);
	await shot(p, 'phone-dashboard');
	await go(p, `/c/${cid}/items/${goBag}`);
	await shot(p, 'phone-kit');
	await go(p, `/c/${cid}/shopping`);
	await shot(p, 'phone-shopping');
	await go(p, `/c/${cid}/scan`);
	await shot(p, 'phone-scan');
	await phone.close();
});
