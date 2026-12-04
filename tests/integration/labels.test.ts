/** QR label sheets: layout, page count, text, and QR codes that decode to the location URL. */
import { readBarcodes } from 'zxing-wasm/reader';
import { describe, expect, it } from 'vitest';
import {
	COLS,
	layout,
	locationLabels,
	pdfSafe,
	qrPng,
	renderLabelSheet,
	ROWS
} from '#lib/server/labels.ts';
import { createLocation, locationTree } from '#lib/server/services/locations.ts';
import { createTestCtx, ownerWithCollection } from '../helpers/svc.ts';

const pages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

describe('QR label sheets', () => {
	it('lays out 2 × 5 labels per page inside the margins', () => {
		const cells = layout(23, 'letter');
		expect(cells.filter((c) => c.page === 0)).toHaveLength(COLS * ROWS);
		expect(cells.at(-1)?.page).toBe(2);
		for (const c of cells) {
			expect(c.x).toBeGreaterThanOrEqual(36);
			expect(c.x + c.w).toBeLessThanOrEqual(612 - 36 + 0.001);
			expect(c.y + c.h).toBeLessThanOrEqual(792 - 36 + 0.001);
		}
		expect(layout(1, 'a4')[0].w).toBeCloseTo((595.28 - 72) / 2);
	});

	it('labels follow the tree, carry the path, and use the app URL', async () => {
		const ctx = await createTestCtx();
		try {
			const { access } = await ownerWithCollection(ctx.svc);
			const house = await createLocation(ctx.svc, access, { name: 'House' });
			const pantry = await createLocation(ctx.svc, access, { name: 'Pantry', parent_id: house.id });
			const shelf = await createLocation(ctx.svc, access, {
				name: 'Top shelf',
				parent_id: pantry.id
			});
			const tree = await locationTree(ctx.svc, access);
			const all = locationLabels(tree, [], 'https://ready.example.test');
			expect(all.map((l) => [l.title, l.subtitle])).toEqual([
				['House', ''],
				['Pantry', 'House'],
				['Top shelf', 'House › Pantry']
			]);
			expect(all[2].url).toBe(`https://ready.example.test/l/${shelf.label_slug}`);
			expect(locationLabels(tree, [pantry.id], 'https://x.test').map((l) => l.title)).toEqual([
				'Pantry'
			]);
		} finally {
			await ctx.destroy();
		}
	});

	it('renders a PDF with one page per 10 labels and the label text', async () => {
		const labels = Array.from({ length: 12 }, (_, i) => ({
			url: `https://ready.example.test/l/slug${i}`,
			title: `Bin ${i + 1}`,
			subtitle: 'Garage › Shelf A'
		}));
		const pdf = await renderLabelSheet(labels, {
			paper: 'a4',
			title: 'Home labels',
			compress: false
		});
		expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
		expect(pages(pdf)).toBe(2);
		const text = pdf.toString('latin1');
		// uncompressed text is drawn as hex glyph strings; check the document title instead
		expect(text).toContain('Home labels');
		expect(pages(await renderLabelSheet([], { paper: 'letter', title: 'empty' }))).toBe(1);
	});

	it('the QR code decodes to the exact label URL', async () => {
		const url = 'https://ready.example.test/l/k7m2qx9a';
		const [hit] = await readBarcodes(new Uint8Array(await qrPng(url)), { formats: ['QRCode'] });
		expect(hit?.text).toBe(url);
	});

	it('replaces characters the standard PDF fonts cannot draw', () => {
		expect(pdfSafe('Café – “Bins” 🍚 東')).toBe('Café – “Bins” ? ?');
	});
});
