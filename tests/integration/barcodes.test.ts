/** Barcodes on items and the optional Open Food Facts lookup (mocked at the HTTP boundary). */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
	addBarcode,
	findByCode,
	listBarcodes,
	removeBarcode
} from '#lib/server/services/barcodes.ts';
import { isProductCode, lookupProduct, parseQuantity } from '#lib/server/services/openfoodfacts.ts';
import { createItem, deleteItem, restoreItem } from '#lib/server/services/items.ts';
import type { Access } from '#lib/server/services/context.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

describe('barcodes', () => {
	let ctx: TestCtx;
	let owner: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access: owner } = await ownerWithCollection(ctx.svc));
	});
	afterAll(async () => ctx.destroy());

	it('adds, finds, refuses duplicates, removes', async () => {
		const beans = await createItem(ctx.svc, owner, { name: 'Black beans' });
		const rice = await createItem(ctx.svc, owner, { name: 'Rice' });
		await addBarcode(ctx.svc, owner, beans.id, { code: ' 4006381333931 ', symbology: 'ean_13' });
		await addBarcode(ctx.svc, owner, beans.id, { code: '012345678905' });
		expect((await listBarcodes(ctx.svc, owner, beans.id)).map((b) => b.code)).toEqual([
			'4006381333931',
			'012345678905'
		]);
		expect(await findByCode(ctx.svc, owner, '4006381333931')).toEqual([
			{ id: beans.id, name: 'Black beans' }
		]);
		await expect(
			addBarcode(ctx.svc, owner, beans.id, { code: '4006381333931' })
		).rejects.toMatchObject({ code: 'conflict', message: 'already on this item' });
		await expect(
			addBarcode(ctx.svc, owner, rice.id, { code: '4006381333931' })
		).rejects.toMatchObject({ code: 'conflict', message: 'already on Black beans' });
		for (const bad of ['', '   ', 'has space', 'x'.repeat(201), 'tab\tcode'])
			await expect(addBarcode(ctx.svc, owner, rice.id, { code: bad })).rejects.toMatchObject({
				code: 'validation'
			});
		const [b] = await listBarcodes(ctx.svc, owner, beans.id);
		await removeBarcode(ctx.svc, owner, b.id);
		expect(await findByCode(ctx.svc, owner, '4006381333931')).toEqual([]);
		await expect(removeBarcode(ctx.svc, owner, b.id)).rejects.toMatchObject({ code: 'not_found' });
		// the code is free again
		await addBarcode(ctx.svc, owner, rice.id, { code: '4006381333931' });
	});

	it('trashed items are not found while trashed; another collection never sees the code', async () => {
		const radio = await createItem(ctx.svc, owner, { name: 'Radio' });
		await addBarcode(ctx.svc, owner, radio.id, { code: 'RADIO-1' });
		await deleteItem(ctx.svc, owner, radio.id);
		expect(await findByCode(ctx.svc, owner, 'RADIO-1')).toEqual([]);
		// the code still belongs to the trashed radio, so restoring it cannot create a double
		const other1 = await createItem(ctx.svc, owner, { name: 'Other radio' });
		await expect(addBarcode(ctx.svc, owner, other1.id, { code: 'RADIO-1' })).rejects.toMatchObject({
			code: 'conflict',
			message: 'already on Radio (in the trash)'
		});
		await restoreItem(ctx.svc, owner, radio.id);
		expect(await findByCode(ctx.svc, owner, 'RADIO-1')).toHaveLength(1);
		const other = await ownerWithCollection(ctx.svc);
		expect(await findByCode(ctx.svc, other.access, 'RADIO-1')).toEqual([]);
		await expect(addBarcode(ctx.svc, other.access, radio.id, { code: 'X1' })).rejects.toMatchObject(
			{ code: 'not_found' }
		);
	});

	it('viewers can look codes up but not change them', async () => {
		const viewer = await memberAccess(ctx.svc, owner.collectionId, 'viewer');
		const lamp = await createItem(ctx.svc, owner, { name: 'Lamp' });
		await expect(addBarcode(ctx.svc, viewer, lamp.id, { code: 'L1' })).rejects.toMatchObject({
			code: 'forbidden'
		});
		await addBarcode(ctx.svc, owner, lamp.id, { code: 'L1' });
		expect(await findByCode(ctx.svc, viewer, 'L1')).toHaveLength(1);
		const [b] = await listBarcodes(ctx.svc, viewer, lamp.id);
		await expect(removeBarcode(ctx.svc, viewer, b.id)).rejects.toMatchObject({
			code: 'forbidden'
		});
	});
});

describe('Open Food Facts lookup (local stub)', () => {
	const hits: { url: string; ua: string | undefined }[] = [];
	let reply: { status: number; body: unknown } = { status: 200, body: {} };
	let server: http.Server;
	let base: string;
	beforeAll(async () => {
		server = http.createServer((req, res) => {
			hits.push({ url: req.url ?? '', ua: req.headers['user-agent'] });
			res.statusCode = reply.status;
			res.setHeader('content-type', 'application/json');
			res.end(JSON.stringify(reply.body));
		});
		await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
		base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	});
	afterAll(() => new Promise<void>((r) => server.close(() => r())));
	beforeEach(() => (hits.length = 0));

	it('maps a known product to name, brand and size; sends only the code', async () => {
		reply = {
			status: 200,
			body: {
				status: 1,
				product: {
					product_name: 'Organic black beans',
					brands: 'Acme, Acme Foods',
					quantity: '425 g'
				}
			}
		};
		expect(await lookupProduct('4006381333931', base)).toEqual({
			code: '4006381333931',
			name: 'Organic black beans',
			brand: 'Acme',
			quantity: '425 g',
			size_amount: 425,
			size_unit: 'g'
		});
		expect(hits).toHaveLength(1);
		expect(hits[0].url).toBe(
			'/api/v2/product/4006381333931.json?fields=product_name%2Cbrands%2Cquantity'
		);
		expect(hits[0].ua).toMatch(/^readykit\/\d+\.\d+\.\d+$/);
	});

	it('unknown products, errors, bad JSON and unreachable servers give null', async () => {
		reply = { status: 200, body: { status: 0, status_verbose: 'product not found' } };
		expect(await lookupProduct('4006381333931', base)).toBeNull();
		reply = { status: 200, body: { status: 1, product: {} } };
		expect(await lookupProduct('4006381333931', base)).toBeNull();
		reply = { status: 500, body: { error: 'x' } };
		expect(await lookupProduct('4006381333931', base)).toBeNull();
		const notJson = (() => Promise.resolve(new Response('<html>'))) as unknown as typeof fetch;
		expect(await lookupProduct('4006381333931', base, notJson)).toBeNull();
		expect(await lookupProduct('4006381333931', 'http://127.0.0.1:1')).toBeNull();
	});

	it('codes that are not product codes are never sent', async () => {
		for (const c of ['RADIO-1', '1234567', '123456789012345', 'https://x.test/l/abc'])
			expect(await lookupProduct(c, base)).toBeNull();
		expect(hits).toEqual([]);
		expect(isProductCode('12345678')).toBe(true);
	});

	it('reads the size from the printed quantity', () => {
		expect(parseQuantity('1.5 L')).toEqual({ amount: 1.5, unit: 'L' });
		expect(parseQuantity('12 x 330 ml')).toEqual({ amount: 330, unit: 'mL' });
		expect(parseQuantity('330ml')).toEqual({ amount: 330, unit: 'mL' });
		expect(parseQuantity('2,5 kg')).toEqual({ amount: 2.5, unit: 'kg' });
		expect(parseQuantity('a box')).toEqual({ amount: null, unit: null });
		expect(parseQuantity(null)).toEqual({ amount: null, unit: null });
	});
});
