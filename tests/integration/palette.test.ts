/** The command palette's quick search, on both databases (int-sqlite and int-postgres). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createItem, deleteItem } from '#lib/server/services/items.ts';
import { addBarcode, removeBarcode } from '#lib/server/services/barcodes.ts';
import { createLocation, deleteLocation } from '#lib/server/services/locations.ts';
import { createTaxonomy } from '#lib/server/services/taxonomy.ts';
import { createTemplate } from '#lib/server/services/templates.ts';
import { createGroup } from '#lib/server/services/groups.ts';
import { quickSearch } from '#lib/server/services/palette.ts';
import type { Access } from '#lib/server/services/context.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';
import { testDbKind } from '../services.ts';

describe(`quickSearch (${testDbKind()})`, () => {
	let ctx: TestCtx;
	let access: Access;
	let other: Access;
	const ids: Record<string, string> = {};
	const short = (hits: Awaited<ReturnType<typeof quickSearch>>) =>
		hits.map((h) => `${h.kind}:${h.name}`);

	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc));
		({ access: other } = await ownerWithCollection(ctx.svc));
		const garage = await createLocation(ctx.svc, access, { name: 'Garage' });
		ids.garage = garage.id;
		ids.shelf = (
			await createLocation(ctx.svc, access, { name: 'Garage shelf', parent_id: garage.id })
		).id;
		ids.gone = (await createLocation(ctx.svc, access, { name: 'Garden shed' })).id;
		await deleteLocation(ctx.svc, access, ids.gone);
		const tag = await createTaxonomy(ctx.svc, access, 'tag', { name: 'Émergency' });
		ids.tag = tag.id;
		ids.cat = (await createTaxonomy(ctx.svc, access, 'category', { name: 'Lighting' })).id;
		ids.lamp = (
			await createItem(ctx.svc, access, { name: 'Head lamp', location_id: garage.id })
		).id;
		ids.beans = (await createItem(ctx.svc, access, { name: 'Black beans' })).id;
		await addBarcode(ctx.svc, access, ids.beans, { code: '4006381333931' });
		ids.code = (await addBarcode(ctx.svc, access, ids.beans, { code: 'CASE-77' })).id;
		ids.kit = (
			await createItem(ctx.svc, access, {
				name: 'Emergency go bag',
				is_kit: true,
				location_id: ids.shelf
			})
		).id;
		ids.trashed = (await createItem(ctx.svc, access, { name: 'Emergency radio' })).id;
		await deleteItem(ctx.svc, access, ids.trashed);
		ids.template = (await createTemplate(ctx.svc, access, { name: 'Emergency kit', lines: [] })).id;
		ids.group = (
			await createGroup(ctx.svc, access, {
				name: 'Emergency water',
				display_unit: 'L',
				membership: 'manual'
			})
		).id;
		// another collection's data never shows up
		await createItem(ctx.svc, other, { name: 'Emergency flares' });
		await createLocation(ctx.svc, other, { name: 'Garage' });
	});
	afterAll(async () => ctx.destroy());

	it('returns nothing for an empty or punctuation-only query', async () => {
		expect(await quickSearch(ctx.svc, access, '')).toEqual([]);
		expect(await quickSearch(ctx.svc, access, '  -- ')).toEqual([]);
	});

	it('finds items, kits, templates, groups and tags by name, accent-insensitively', async () => {
		const hits = await quickSearch(ctx.svc, access, 'emerg');
		expect(short(hits).sort()).toEqual(
			[
				'kit:Emergency go bag',
				'template:Emergency kit',
				'group:Emergency water',
				'tag:Émergency'
			].sort()
		);
		const kit = hits.find((h) => h.kind === 'kit');
		expect(kit).toMatchObject({
			id: ids.kit,
			detail: 'Garage shelf',
			href: `/c/${access.collectionId}/items/${ids.kit}`
		});
		expect(hits.find((h) => h.kind === 'tag')?.href).toBe(
			`/c/${access.collectionId}/items?tag=${ids.tag}`
		);
		expect(hits.find((h) => h.kind === 'template')?.href).toBe(
			`/c/${access.collectionId}/templates/${ids.template}`
		);
		expect(hits.find((h) => h.kind === 'group')?.href).toBe(
			`/c/${access.collectionId}/groups/${ids.group}`
		);
	});

	it('puts an exact barcode match first and flags it', async () => {
		const hits = await quickSearch(ctx.svc, access, ' 4006381333931 ');
		expect(hits[0]).toMatchObject({
			kind: 'item',
			id: ids.beans,
			name: 'Black beans',
			barcode: true
		});
		expect(hits.filter((h) => h.id === ids.beans)).toHaveLength(1);
		// a prefix of the code is a plain search hit, not a barcode match
		const partial = await quickSearch(ctx.svc, access, '400638');
		expect(partial[0]).toMatchObject({ id: ids.beans });
		expect(partial[0].barcode).toBeUndefined();
		// adding and removing a barcode updates the item's search text
		expect(short(await quickSearch(ctx.svc, access, 'case 77'))).toEqual(['item:Black beans']);
		await removeBarcode(ctx.svc, access, ids.code);
		expect(await quickSearch(ctx.svc, access, 'case 77')).toEqual([]);
	});

	it('matches every word as a prefix, ranks names that start with the query first', async () => {
		const hits = await quickSearch(ctx.svc, access, 'gar');
		const locations = hits.filter((h) => h.kind === 'location');
		expect(locations.map((h) => h.name)).toEqual(['Garage', 'Garage shelf']);
		expect(locations[1].detail).toBe('Garage');
		// items in the garage match through their location path (search engine)
		expect(short(hits)).toContain('item:Head lamp');
		expect(hits.find((h) => h.id === ids.lamp)?.detail).toBe('Garage');
		expect(short(await quickSearch(ctx.svc, access, 'shelf gar'))).toContain(
			'location:Garage shelf'
		);
		expect(short(await quickSearch(ctx.svc, access, 'lighting'))).toEqual(['category:Lighting']);
		expect(await quickSearch(ctx.svc, access, 'garage nothing')).toEqual([]);
	});

	it('leaves out trashed items and locations, and caps the item count', async () => {
		const names = short(await quickSearch(ctx.svc, access, 'emergency radio'));
		expect(names).toEqual([]);
		expect(short(await quickSearch(ctx.svc, access, 'garden'))).toEqual([]);
		for (let i = 0; i < 4; i++) await createItem(ctx.svc, access, { name: `Candle ${i}` });
		const capped = await quickSearch(ctx.svc, access, 'candle', 3);
		expect(capped.filter((h) => h.kind === 'item')).toHaveLength(3);
	});

	it('works for viewers and keeps collections apart', async () => {
		const viewer = await memberAccess(ctx.svc, access.collectionId, 'viewer');
		expect(short(await quickSearch(ctx.svc, viewer, 'black'))).toEqual(['item:Black beans']);
		expect(short(await quickSearch(ctx.svc, other, 'emerg'))).toEqual(['item:Emergency flares']);
		expect(short(await quickSearch(ctx.svc, other, '4006381333931'))).toEqual([]);
	});
});
