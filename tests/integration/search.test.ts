/**
 * One behaviour suite for both search providers: it runs as int-sqlite (SqliteFts5Search)
 * and int-postgres (PostgresFtsSearch).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	createItem,
	deleteItem,
	listItems,
	restoreItem,
	updateItem
} from '#lib/server/services/items.ts';
import { addBatch } from '#lib/server/services/batches.ts';
import { createLocation, updateLocation } from '#lib/server/services/locations.ts';
import { createTaxonomy, deleteTaxonomy } from '#lib/server/services/taxonomy.ts';
import { searchItemIds } from '#lib/server/services/search.ts';
import { normalizeText, queryTokens } from '#lib/server/search/index.ts';
import type { Access } from '#lib/server/services/context.ts';
import { createTestCtx, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';
import { testDbKind } from '../services.ts';

describe(`search behaviour (${testDbKind() === 'sqlite' ? 'SQLite FTS5' : 'Postgres FTS'})`, () => {
	let ctx: TestCtx;
	let access: Access;
	const ids: Record<string, string> = {};
	const names = async (q: string) => (await listItems(ctx.svc, access, { q })).map((i) => i.name);

	beforeAll(async () => {
		ctx = await createTestCtx();
		expect(ctx.svc.search.name).toBe(testDbKind() === 'sqlite' ? 'sqlite-fts5' : 'postgres-fts');
		({ access } = await ownerWithCollection(ctx.svc));
		const garage = await createLocation(ctx.svc, access, { name: 'Garage' });
		const tag = await createTaxonomy(ctx.svc, access, 'tag', { name: 'Emergency' });
		const cat = await createTaxonomy(ctx.svc, access, 'category', { name: 'Lighting' });
		ids.flash = (
			await createItem(ctx.svc, access, {
				name: 'LED Flashlight',
				category_id: cat.id,
				tags: [tag.id],
				location_id: garage.id
			})
		).id;
		ids.crank = (
			await createItem(ctx.svc, access, { name: 'Crème brûlée kit', purpose: 'Morale boost' })
		).id;
		ids.aa = (
			await createItem(ctx.svc, access, {
				name: 'AA-batteries (24 pack)',
				notes: 'Lithium, for the headlamp'
			})
		).id;
		ids.water = (
			await createItem(ctx.svc, access, { name: 'Water 1.5L bottles', tracking: 'batched' })
		).id;
		await addBatch(ctx.svc, access, ids.water, { quantity: 6, vendor: 'Costco Wholesale' });
	});
	afterAll(async () => ctx.destroy());

	it('normalises text identically for both engines', () => {
		expect(normalizeText('Crème  Brûlée—KIT!')).toBe('creme brulee kit');
		expect(queryTokens('AA-batteries, 24')).toEqual(['aa', 'batteries', '24']);
		expect(queryTokens('  ...  ')).toEqual([]);
	});

	it('matches word prefixes, case-insensitively', async () => {
		expect(await names('flash')).toEqual(['LED Flashlight']);
		expect(await names('FLASHLIGHT')).toEqual(['LED Flashlight']);
		expect(await names('led')).toEqual(['LED Flashlight']);
	});

	it('requires every word (AND)', async () => {
		expect(await names('led flash')).toEqual(['LED Flashlight']);
		expect(await names('led water')).toEqual([]);
	});

	it('ignores accents in both directions', async () => {
		expect(await names('creme brulee')).toEqual(['Crème brûlée kit']);
		expect(await names('crème')).toEqual(['Crème brûlée kit']);
	});

	it('searches purpose, notes, tags, category, location and batch vendor', async () => {
		expect(await names('morale')).toEqual(['Crème brûlée kit']);
		expect(await names('lithium headlamp')).toEqual(['AA-batteries (24 pack)']);
		expect(await names('emergency')).toEqual(['LED Flashlight']);
		expect(await names('lighting')).toEqual(['LED Flashlight']);
		expect(await names('garage')).toEqual(['LED Flashlight']);
		expect(await names('costco')).toEqual(['Water 1.5L bottles']);
	});

	it('handles punctuation and numbers in queries', async () => {
		expect(await names('aa-batt')).toEqual(['AA-batteries (24 pack)']);
		expect(await names('24 pack')).toEqual(['AA-batteries (24 pack)']);
		expect(await names('1.5l')).toEqual(['Water 1.5L bottles']);
		expect(await names('"); drop table items; --')).toEqual([]);
		expect(await names('')).toEqual((await listItems(ctx.svc, access)).map((i) => i.name));
	});

	it('follows renames of the item, its location and its tags', async () => {
		await updateItem(ctx.svc, access, ids.crank, { name: 'Dessert kit', purpose: 'Morale boost' });
		expect(await names('creme')).toEqual([]);
		expect(await names('dessert')).toEqual(['Dessert kit']);
		const loc = (await listItems(ctx.svc, access, { q: 'garage' }))[0].location_id as string;
		await updateLocation(ctx.svc, access, loc, { name: 'Workshop' });
		expect(await names('workshop')).toEqual(['LED Flashlight']);
		expect(await names('garage')).toEqual([]);
		const tagId = (
			await ctx.svc.db
				.selectFrom('tags')
				.select('id')
				.where('name', '=', 'Emergency')
				.executeTakeFirstOrThrow()
		).id;
		await deleteTaxonomy(ctx.svc, access, 'tag', tagId);
		expect(await names('emergency')).toEqual([]);
	});

	it('hides trashed items and finds them again after restore', async () => {
		await deleteItem(ctx.svc, access, ids.aa);
		expect(await names('batteries')).toEqual([]);
		await restoreItem(ctx.svc, access, ids.aa);
		expect(await names('batteries')).toEqual(['AA-batteries (24 pack)']);
	});

	it('is scoped to the collection', async () => {
		const other = await ownerWithCollection(ctx.svc);
		await createItem(ctx.svc, other.access, { name: 'LED Flashlight (other site)' });
		expect(await names('flashlight')).toEqual(['LED Flashlight']);
		expect(await searchItemIds(ctx.svc, other.access, 'flashlight')).toHaveLength(1);
	});

	it('ranks multiple hits and respects the limit', async () => {
		for (let i = 0; i < 5; i++) await createItem(ctx.svc, access, { name: `Candle ${i}` });
		expect(await searchItemIds(ctx.svc, access, 'candle', 3)).toHaveLength(3);
		expect((await names('candle')).length).toBe(5);
	});
});
