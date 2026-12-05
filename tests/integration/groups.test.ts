import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createItem, deleteItem, updateItem } from '#lib/server/services/items.ts';
import { addBatch } from '#lib/server/services/batches.ts';
import { createTaxonomy, deleteTaxonomy } from '#lib/server/services/taxonomy.ts';
import { createLocation } from '#lib/server/services/locations.ts';
import {
	addGroupMember,
	createGroup,
	deleteGroup,
	getGroup,
	groupTotals,
	listGroups,
	locationTotals,
	removeGroupMember,
	updateGroup
} from '#lib/server/services/groups.ts';
import { dashboard } from '#lib/server/services/dashboard.ts';
import { listTrash, purgeFromTrash, restoreFromTrash } from '#lib/server/services/trash.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';
import type { Access } from '#lib/server/services/context.ts';

describe('groups', () => {
	let ctx: TestCtx;
	let access: Access;
	let collectionId: string;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc));
		collectionId = access.collectionId;
	});
	afterAll(async () => ctx.destroy());

	it('manual group: totals across units, converted to the display unit', async () => {
		const jugs = await createItem(ctx.svc, access, {
			name: 'Water jugs',
			quantity: '3',
			size_amount: '1',
			size_unit: 'gal'
		});
		const bottles = await createItem(ctx.svc, access, {
			name: 'Water bottles',
			quantity: '24',
			size_amount: '0.5',
			size_unit: 'L'
		});
		const tank = await createItem(ctx.svc, access, { name: 'Tank', unit: 'L', quantity: '100' });
		const g = await createGroup(ctx.svc, access, {
			name: 'Drinking water',
			display_unit: 'L',
			membership: 'manual',
			target_amount: '200',
			daily_need: '8'
		});
		for (const i of [jugs, bottles, tank]) await addGroupMember(ctx.svc, access, g.id, i.id);
		await expect(addGroupMember(ctx.svc, access, g.id, tank.id)).rejects.toMatchObject({
			code: 'validation'
		});

		const t = await groupTotals(ctx.svc, access, g.id);
		// 3 gal = 11.356235 L; 24 × 0.5 = 12 L; 100 L
		expect(t.total).toEqual({ amount: 123.356235, unit: 'L' });
		expect(t.total_in_display_unit).toBeCloseTo(123.356235, 6);
		expect(t.progress).toBeCloseTo(123.356 / 200, 4);
		expect(t.days_of_supply).toBeCloseTo(123.356 / 8, 3);
		expect(t.members.map((m) => [m.name, m.amount, m.unit])).toEqual([
			['Tank', 100, 'L'],
			['Water bottles', 12, 'L'],
			['Water jugs', 11.356235, 'L']
		]);
		expect(t.excluded).toEqual([]);

		// an imperial viewer sees gallons
		const imperial = { ...access, unitSystem: 'imperial' as const };
		const ti = await groupTotals(ctx.svc, imperial, g.id);
		expect(ti.total.unit).toBe('gal');
		expect(ti.total.amount).toBeCloseTo(32.588, 2);
		expect(ti.target).toEqual({ amount: expect.closeTo(52.834, 2) as number, unit: 'gal' });

		await removeGroupMember(ctx.svc, access, g.id, tank.id);
		expect((await groupTotals(ctx.svc, access, g.id)).total.amount).toBe(23.356235);
	});

	it('members with another dimension or no size are listed separately, never added', async () => {
		const rice = await createItem(ctx.svc, access, {
			name: 'Rice',
			quantity: '2',
			size_amount: '5',
			size_unit: 'kg'
		});
		const filters = await createItem(ctx.svc, access, { name: 'Filters', quantity: '4' });
		const water = await createItem(ctx.svc, access, { name: 'Jug', unit: 'gal', quantity: '1' });
		const g = await createGroup(ctx.svc, access, {
			name: 'Mixed',
			display_unit: 'gal',
			membership: 'manual'
		});
		for (const i of [rice, filters, water]) await addGroupMember(ctx.svc, access, g.id, i.id);
		const t = await groupTotals(ctx.svc, access, g.id);
		// a metric viewer sees the gallon in litres
		expect(t.total).toEqual({ amount: 3.785412, unit: 'L' });
		expect(t.total_in_display_unit).toBe(1);
		expect(t.excluded).toEqual([
			{ item_id: filters.id, name: 'Filters', reason: 'no_amount' },
			{ item_id: rice.id, name: 'Rice', reason: 'other_dimension' }
		]);
		expect(t.progress).toBeNull();
		expect(t.days_of_supply).toBeNull();
	});

	it('batched members count the sum of their batches; trashed and retired members drop out', async () => {
		const cans = await createItem(ctx.svc, access, {
			name: 'Canned water',
			tracking: 'batched',
			size_amount: '355',
			size_unit: 'mL'
		});
		await addBatch(ctx.svc, access, cans.id, { quantity: '10' });
		await addBatch(ctx.svc, access, cans.id, { quantity: '2' });
		const spare = await createItem(ctx.svc, access, { name: 'Spare', unit: 'L', quantity: '5' });
		const old = await createItem(ctx.svc, access, { name: 'Old', unit: 'L', quantity: '7' });
		const g = await createGroup(ctx.svc, access, {
			name: 'Cans',
			display_unit: 'L',
			membership: 'manual'
		});
		for (const i of [cans, spare, old]) await addGroupMember(ctx.svc, access, g.id, i.id);
		expect((await groupTotals(ctx.svc, access, g.id)).total.amount).toBe(16.26);
		await deleteItem(ctx.svc, access, spare.id);
		await updateItem(ctx.svc, access, old.id, {
			name: 'Old',
			unit: 'L',
			quantity: '7',
			status: 'retired'
		});
		const t = await groupTotals(ctx.svc, access, g.id);
		expect(t.total.amount).toBe(4.26);
		expect(t.members.map((m) => m.name)).toEqual(['Canned water']);
		// inactive members stay visible (and removable) instead of silently lingering
		expect(t.excluded).toEqual([
			{ item_id: old.id, name: 'Old', reason: 'inactive' },
			{ item_id: spare.id, name: 'Spare', reason: 'inactive' }
		]);
		await removeGroupMember(ctx.svc, access, g.id, old.id);
		expect((await groupTotals(ctx.svc, access, g.id)).excluded.map((x) => x.name)).toEqual([
			'Spare'
		]);
	});

	it('rule groups: members are the items matching the rule (kits are not members)', async () => {
		const drinking = await createTaxonomy(ctx.svc, access, 'tag', { name: 'drinking' });
		const a = await createItem(ctx.svc, access, {
			name: 'Barrel',
			unit: 'gal',
			quantity: '55',
			tags: [drinking.id]
		});
		await createItem(ctx.svc, access, { name: 'Cleaning water', unit: 'gal', quantity: '5' });
		await createItem(ctx.svc, access, { name: 'Bag', is_kit: true, tags: [drinking.id] });
		const g = await createGroup(ctx.svc, access, {
			name: 'Drinking (rule)',
			display_unit: 'gal',
			membership: 'rule',
			rule: { tag: drinking.id }
		});
		const t = await groupTotals(ctx.svc, access, g.id);
		expect(t.members.map((m) => m.item_id)).toEqual([a.id]);
		expect(t.total_in_display_unit).toBe(55);
		await expect(addGroupMember(ctx.svc, access, g.id, a.id)).rejects.toMatchObject({
			code: 'validation'
		});
		// a trashed tag matches nothing (same as kit templates)
		await deleteTaxonomy(ctx.svc, access, 'tag', drinking.id);
		expect((await groupTotals(ctx.svc, access, g.id)).members).toEqual([]);
		await restoreFromTrash(ctx.svc, access, 'tag', drinking.id);
		expect((await groupTotals(ctx.svc, access, g.id)).members.map((m) => m.item_id)).toEqual([
			a.id
		]);
		// rule groups need a rule; manual groups ignore one
		await expect(
			createGroup(ctx.svc, access, { name: 'x', display_unit: 'L', membership: 'rule' })
		).rejects.toMatchObject({ code: 'validation' });
		await expect(
			createGroup(ctx.svc, access, {
				name: 'x',
				display_unit: 'L',
				membership: 'rule',
				rule: { tag: 'nope' }
			})
		).rejects.toMatchObject({ code: 'validation' });
	});

	it('rule groups with several conditions: tag A and tag B, not category C; all or any', async () => {
		const ta = await createTaxonomy(ctx.svc, access, 'tag', { name: 'multi-a' });
		const tb = await createTaxonomy(ctx.svc, access, 'tag', { name: 'multi-b' });
		const cc = await createTaxonomy(ctx.svc, access, 'category', { name: 'multi-c' });
		const both = await createItem(ctx.svc, access, {
			name: 'Both tags',
			unit: 'L',
			quantity: '2',
			tags: [ta.id, tb.id]
		});
		const bothInC = await createItem(ctx.svc, access, {
			name: 'Both tags in C',
			unit: 'L',
			quantity: '3',
			tags: [ta.id, tb.id],
			category_id: cc.id
		});
		const onlyA = await createItem(ctx.svc, access, {
			name: 'Only A',
			unit: 'L',
			quantity: '5',
			tags: [ta.id]
		});
		const rule = {
			mode: 'all',
			conditions: [
				{ field: 'tag', negate: false, value: ta.id },
				{ field: 'tag', negate: false, value: tb.id },
				{ field: 'category', negate: true, value: cc.id }
			]
		};
		const g = await createGroup(ctx.svc, access, {
			name: 'A and B, not C',
			display_unit: 'L',
			membership: 'rule',
			rule
		});
		expect(JSON.parse(g.rule ?? '')).toEqual(rule);
		let t = await groupTotals(ctx.svc, access, g.id);
		expect(t.members.map((m) => m.item_id)).toEqual([both.id]);
		expect(t.total_in_display_unit).toBe(2);

		await updateGroup(ctx.svc, access, g.id, {
			name: 'A or B',
			display_unit: 'L',
			membership: 'rule',
			rule: { mode: 'any', conditions: rule.conditions.slice(0, 2) }
		});
		t = await groupTotals(ctx.svc, access, g.id);
		expect(t.members.map((m) => m.item_id).sort()).toEqual([both.id, bothInC.id, onlyA.id].sort());

		// every referenced tag and category must exist and be live, "is not" ones included
		await expect(
			createGroup(ctx.svc, access, {
				name: 'x',
				display_unit: 'L',
				membership: 'rule',
				rule: { mode: 'all', conditions: [{ field: 'category', negate: true, value: 'nope' }] }
			})
		).rejects.toMatchObject({ code: 'validation' });
		await deleteTaxonomy(ctx.svc, access, 'tag', tb.id);
		await expect(
			createGroup(ctx.svc, access, {
				name: 'x',
				display_unit: 'L',
				membership: 'rule',
				rule: { mode: 'all', conditions: [{ field: 'tag', negate: true, value: tb.id }] }
			})
		).rejects.toMatchObject({ code: 'validation' });
		await expect(
			createGroup(ctx.svc, access, {
				name: 'x',
				display_unit: 'L',
				membership: 'rule',
				rule: { mode: 'all', conditions: [] }
			})
		).rejects.toMatchObject({ code: 'validation' });
	});

	it('rule groups saved in the older single-rule format still resolve', async () => {
		const t = await createTaxonomy(ctx.svc, access, 'tag', { name: 'legacy' });
		const it1 = await createItem(ctx.svc, access, {
			name: 'Legacy jug',
			unit: 'L',
			quantity: '1',
			tags: [t.id]
		});
		await createItem(ctx.svc, access, { name: 'Legacy other', unit: 'L', quantity: '1' });
		const g = await createGroup(ctx.svc, access, {
			name: 'Legacy',
			display_unit: 'L',
			membership: 'manual'
		});
		// as stored before 0.4.2
		await ctx.svc.db
			.updateTable('groups')
			.set({ membership: 'rule', rule: JSON.stringify({ tag: t.id, nameContains: 'jug' }) })
			.where('id', '=', g.id)
			.execute();
		expect((await groupTotals(ctx.svc, access, g.id)).members.map((m) => m.item_id)).toEqual([
			it1.id
		]);
	});

	it('validates display unit, target and daily need; edits; viewers read only', async () => {
		await expect(
			createGroup(ctx.svc, access, { name: 'x', display_unit: 'buckets', membership: 'manual' })
		).rejects.toMatchObject({ code: 'validation' });
		await expect(
			createGroup(ctx.svc, access, {
				name: 'x',
				display_unit: 'L',
				membership: 'manual',
				target_amount: '-1'
			})
		).rejects.toMatchObject({ code: 'validation' });
		const g = await createGroup(ctx.svc, access, {
			name: 'Fuel',
			display_unit: 'gal',
			membership: 'manual',
			pinned: 'on'
		});
		expect(g.pinned).toBe(1);
		const u = await updateGroup(ctx.svc, access, g.id, {
			name: 'Generator fuel',
			display_unit: 'L',
			membership: 'manual',
			daily_need: '4'
		});
		expect(u).toMatchObject({
			name: 'Generator fuel',
			display_unit: 'L',
			pinned: 0,
			daily_need: 4
		});
		const viewer = await memberAccess(ctx.svc, collectionId, 'viewer');
		expect((await listGroups(ctx.svc, viewer)).some((x) => x.id === g.id)).toBe(true);
		await expect(
			updateGroup(ctx.svc, viewer, g.id, { name: 'y', display_unit: 'L', membership: 'manual' })
		).rejects.toMatchObject({ code: 'forbidden' });
		const item = await createItem(ctx.svc, access, { name: 'Can', unit: 'L', quantity: '1' });
		await expect(addGroupMember(ctx.svc, viewer, g.id, item.id)).rejects.toMatchObject({
			code: 'forbidden'
		});
	});

	it('pinned groups appear on the dashboard with totals', async () => {
		const { access: a2 } = await ownerWithCollection(ctx.svc);
		const item = await createItem(ctx.svc, a2, { name: 'Propane', unit: 'lb', quantity: '20' });
		const g = await createGroup(ctx.svc, a2, {
			name: 'Propane',
			display_unit: 'lb',
			membership: 'manual',
			pinned: true,
			target_amount: '40'
		});
		await createGroup(ctx.svc, a2, { name: 'Unpinned', display_unit: 'lb', membership: 'manual' });
		await addGroupMember(ctx.svc, a2, g.id, item.id);
		const d = await dashboard(ctx.svc, a2);
		expect(d.groups).toEqual([
			expect.objectContaining({
				id: g.id,
				name: 'Propane',
				total: { amount: 9.071847, unit: 'kg' },
				progress: 0.5
			})
		]);
	});

	it('trash: restore and purge', async () => {
		const g = await createGroup(ctx.svc, access, {
			name: 'Temp',
			display_unit: 'L',
			membership: 'manual'
		});
		const item = await createItem(ctx.svc, access, { name: 'T', unit: 'L', quantity: '1' });
		await addGroupMember(ctx.svc, access, g.id, item.id);
		await deleteGroup(ctx.svc, access, g.id);
		await expect(getGroup(ctx.svc, access, g.id)).rejects.toMatchObject({ code: 'not_found' });
		expect(
			(await listTrash(ctx.svc, access)).some((e) => e.type === 'group' && e.id === g.id)
		).toBe(true);
		await restoreFromTrash(ctx.svc, access, 'group', g.id);
		expect((await groupTotals(ctx.svc, access, g.id)).total.amount).toBe(1);
		await deleteGroup(ctx.svc, access, g.id);
		await purgeFromTrash(ctx.svc, access, 'group', g.id);
		const left = await ctx.svc.db
			.selectFrom('group_members')
			.select('item_id')
			.where('group_id', '=', g.id)
			.execute();
		expect(left).toEqual([]);
	});
});

describe('location rollups', () => {
	let ctx: TestCtx;
	let access: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc));
	});
	afterAll(async () => ctx.destroy());

	it('a location shows its subtree totals by unit, kit contents included', async () => {
		const garage = await createLocation(ctx.svc, access, { name: 'Garage' });
		const shelf = await createLocation(ctx.svc, access, { name: 'Shelf', parent_id: garage.id });
		await createItem(ctx.svc, access, {
			name: 'Jug',
			unit: 'gal',
			quantity: '2',
			location_id: garage.id
		});
		await createItem(ctx.svc, access, {
			name: 'Bottles',
			quantity: '4',
			size_amount: '1',
			size_unit: 'L',
			location_id: shelf.id
		});
		await createItem(ctx.svc, access, {
			name: 'Batteries',
			unit: 'ea',
			quantity: '12',
			location_id: shelf.id
		});
		const kit = await createItem(ctx.svc, access, {
			name: 'Bag',
			is_kit: true,
			location_id: shelf.id
		});
		await createItem(ctx.svc, access, {
			name: 'Pouches',
			unit: 'ea',
			quantity: '3',
			parent_item_id: kit.id
		});
		await createItem(ctx.svc, access, {
			name: 'Rope',
			unit: 'm',
			quantity: '15',
			parent_item_id: kit.id
		});
		await createItem(ctx.svc, access, {
			name: 'Retired',
			unit: 'L',
			quantity: '50',
			status: 'retired',
			location_id: shelf.id
		});

		expect(await locationTotals(ctx.svc, access, garage.id)).toEqual([
			{ amount: 11.570824, unit: 'L' },
			{ amount: 15, unit: 'm' },
			{ amount: 15, unit: 'ea' }
		]);
		expect(await locationTotals(ctx.svc, access, shelf.id)).toEqual([
			{ amount: 4, unit: 'L' },
			{ amount: 15, unit: 'm' },
			{ amount: 15, unit: 'ea' }
		]);
		const imperial = { ...access, unitSystem: 'imperial' as const };
		expect(await locationTotals(ctx.svc, imperial, shelf.id)).toEqual([
			{ amount: 1.056688, unit: 'gal' },
			{ amount: 49.212598, unit: 'ft' },
			{ amount: 15, unit: 'ea' }
		]);
	});
});
