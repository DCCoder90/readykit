import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	createTaxonomy,
	deleteTaxonomy,
	listTaxonomy,
	resolveTags
} from '#lib/server/services/taxonomy.ts';
import { listHistory } from '#lib/server/services/history.ts';
import { tx } from '#lib/server/services/context.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

describe('resolveTags', () => {
	let ctx: TestCtx;
	beforeAll(async () => {
		ctx = await createTestCtx();
	});
	afterAll(async () => ctx.destroy());

	it('reuses tags case- and accent-insensitively, creates the rest with history', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const cafe = await createTaxonomy(ctx.svc, access, 'tag', { name: 'Café' });
		const ids = await resolveTags(
			ctx.svc,
			access,
			[cafe.id, 'new:CAFE', 'new:  Rain   gear ', 'new:rain gear', 'new:'],
			{ create: true }
		);
		const tags = await listTaxonomy(ctx.svc, access, 'tag');
		expect(tags.map((t) => t.name)).toEqual(['Café', 'Rain gear']);
		const rain = tags.find((t) => t.name === 'Rain gear')!;
		expect(ids).toEqual([cafe.id, rain.id]);
		const h = await listHistory(ctx.svc, access, { entityType: 'tag', entityId: rain.id });
		expect(h.map((e) => e.action)).toEqual(['create']);
		// nothing to do
		expect(await resolveTags(ctx.svc, access, [], { create: true })).toEqual([]);
	});

	it('the oldest live match wins; deleted tags are not reused', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const old = await createTaxonomy(ctx.svc, access, 'tag', { name: 'water' });
		ctx.clock.now = new Date(ctx.clock.now.getTime() + 1000);
		await createTaxonomy(ctx.svc, access, 'tag', { name: 'Water' });
		expect(await resolveTags(ctx.svc, access, ['new:WATER'], { create: true })).toEqual([old.id]);

		const gone = await createTaxonomy(ctx.svc, access, 'tag', { name: 'Candles' });
		await deleteTaxonomy(ctx.svc, access, 'tag', gone.id);
		const [fresh] = await resolveTags(ctx.svc, access, ['new:candles'], { create: true });
		expect(fresh).not.toBe(gone.id);
		await expect(resolveTags(ctx.svc, access, [gone.id], { create: true })).rejects.toMatchObject({
			code: 'validation'
		});
	});

	it('rejects unknown names without create, for viewers, over the cap and when too long', async () => {
		const { access, collection } = await ownerWithCollection(ctx.svc);
		const known = await createTaxonomy(ctx.svc, access, 'tag', { name: 'Known' });
		// matching an existing tag needs no write access
		const viewer = await memberAccess(ctx.svc, collection.id, 'viewer');
		expect(await resolveTags(ctx.svc, viewer, ['new:known'], { create: true })).toEqual([known.id]);
		await expect(
			resolveTags(ctx.svc, viewer, ['new:Other'], { create: true })
		).rejects.toMatchObject({ code: 'validation' });
		await expect(
			resolveTags(ctx.svc, access, ['new:Other'], { create: false })
		).rejects.toMatchObject({ code: 'validation' });
		const many = Array.from({ length: 31 }, (_, i) => `new:tag ${i}`);
		await expect(resolveTags(ctx.svc, access, many, { create: true })).rejects.toMatchObject({
			code: 'validation'
		});
		await expect(
			resolveTags(ctx.svc, access, [`new:${'x'.repeat(81)}`], { create: true })
		).rejects.toMatchObject({ code: 'validation' });
		// 30 is fine
		expect(await resolveTags(ctx.svc, access, many.slice(0, 30), { create: true })).toHaveLength(
			30
		);
		// another collection's tag is unknown here
		const other = await ownerWithCollection(ctx.svc);
		await expect(
			resolveTags(ctx.svc, other.access, [known.id], { create: true })
		).rejects.toMatchObject({ code: 'validation' });
	});

	it('runs in the caller transaction', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		await expect(
			tx(ctx.svc, async (s) => {
				await resolveTags(s, access, ['new:Rolled back'], { create: true });
				throw new Error('boom');
			})
		).rejects.toThrow('boom');
		expect(await listTaxonomy(ctx.svc, access, 'tag')).toEqual([]);
	});
});
