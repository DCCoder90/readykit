import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createItem, deleteItem } from '#lib/server/services/items.ts';
import { addBatch } from '#lib/server/services/batches.ts';
import { createLocation } from '#lib/server/services/locations.ts';
import { createTaxonomy } from '#lib/server/services/taxonomy.ts';
import { createPoint } from '#lib/server/services/inspections.ts';
import { createTemplate } from '#lib/server/services/templates.ts';
import { addGroupMember, createGroup } from '#lib/server/services/groups.ts';
import { addShopping } from '#lib/server/services/shopping.ts';
import { updateAttachment, uploadAttachment } from '#lib/server/services/attachments.ts';
import { buildSnapshot } from '#lib/server/services/snapshot.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

const text = (s: string) => new TextEncoder().encode(s);

describe('offline snapshot', () => {
	let ctx: TestCtx;
	beforeAll(async () => {
		ctx = await createTestCtx();
	});
	afterAll(async () => ctx.destroy());

	it('holds everything the read-only offline mode shows, for the user’s collections only', async () => {
		const { user, collection, access } = await ownerWithCollection(ctx.svc, 'Europe/Berlin');
		const other = await ownerWithCollection(ctx.svc);
		await createItem(ctx.svc, other.access, { name: 'Not mine' });

		const shed = await createLocation(ctx.svc, access, { name: 'Shed' });
		const cat = await createTaxonomy(ctx.svc, access, 'category', { name: 'Water' });
		const tag = await createTaxonomy(ctx.svc, access, 'tag', { name: 'drinking' });
		const tpl = await createTemplate(ctx.svc, access, {
			name: 'Go bag',
			lines: [{ label: 'Water', required_qty: '2', match: { nameContains: 'water' } }]
		});
		const kit = await createItem(ctx.svc, access, {
			name: 'Bag',
			is_kit: true,
			kit_template_id: tpl.id,
			location_id: shed.id
		});
		const water = await createItem(ctx.svc, access, {
			name: 'Water pouch',
			parent_item_id: kit.id,
			tracking: 'batched',
			size_amount: '0.5',
			size_unit: 'L',
			category_id: cat.id,
			tags: [tag.id],
			notes: 'Datrex'
		});
		await addBatch(ctx.svc, access, water.id, { quantity: '1', printed_expiry: '2031-05-01' });
		await createPoint(ctx.svc, access, water.id, {
			name: 'Check seals',
			checklist: '- no leaks',
			interval_value: '6',
			interval_unit: 'months'
		});
		const gone = await createItem(ctx.svc, access, { name: 'Trashed thing' });
		await deleteItem(ctx.svc, access, gone.id);
		const g = await createGroup(ctx.svc, access, {
			name: 'Drinking',
			display_unit: 'L',
			membership: 'manual',
			pinned: true
		});
		await addGroupMember(ctx.svc, access, g.id, water.id);
		await addShopping(ctx.svc, access, { text: 'Matches', quantity: '2' });
		const manual = await uploadAttachment(ctx.svc, access, {
			owner_type: 'item',
			owner_id: water.id,
			filename: 'manual.txt',
			data: text('how to use')
		});
		await updateAttachment(ctx.svc, access, manual.id, { available_offline: true, kind: 'manual' });
		await uploadAttachment(ctx.svc, access, {
			owner_type: 'item',
			owner_id: water.id,
			filename: 'online-only.txt',
			data: text('x')
		});
		// an offline file of an item in the trash is not downloaded
		const trashedOwner = await createItem(ctx.svc, access, { name: 'Old manual holder' });
		const orphan = await uploadAttachment(ctx.svc, access, {
			owner_type: 'item',
			owner_id: trashedOwner.id,
			filename: 'orphan.txt',
			data: text('x')
		});
		await updateAttachment(ctx.svc, access, orphan.id, { available_offline: true });
		await deleteItem(ctx.svc, access, trashedOwner.id);

		const s = await buildSnapshot(ctx.svc, user);
		expect(s.version).toBe(1);
		expect(s.user).toEqual({ id: user.id, name: user.name, unit_system: 'metric' });
		expect(s.collections.map((c) => c.id)).toEqual([collection.id]);
		const c = s.collections[0];
		expect(c).toMatchObject({
			name: 'Home',
			timezone: 'Europe/Berlin',
			role: 'owner',
			soon_days: 14
		});
		expect(c.locations.map((l) => l.name)).toEqual(['Shed']);
		expect(c.items.map((i) => i.name).sort()).toEqual(['Bag', 'Water pouch']);
		const wi = c.items.find((i) => i.id === water.id);
		expect(wi).toMatchObject({
			parent_item_id: kit.id,
			category: 'Water',
			tags: ['drinking'],
			qty: 1,
			notes: 'Datrex',
			total: { amount: 0.5, unit: 'L' }
		});
		expect(c.batches).toEqual([
			expect.objectContaining({ item_id: water.id, quantity: 1, effective_expiry: '2031-05-01' })
		]);
		expect(c.points).toEqual([
			expect.objectContaining({
				item_id: water.id,
				name: 'Check seals',
				checklist: '- no leaks',
				interval_value: 6,
				interval_unit: 'months',
				next_due: expect.any(String) as string
			})
		]);
		expect(c.kits).toEqual([
			expect.objectContaining({
				item_id: kit.id,
				status: 'incomplete',
				template: 'Go bag',
				lines: [expect.objectContaining({ label: 'Water', have: 1, required: 2, met: false })]
			})
		]);
		expect(c.groups).toEqual([
			expect.objectContaining({
				id: g.id,
				name: 'Drinking',
				pinned: true,
				total: { amount: 0.5, unit: 'L' }
			})
		]);
		expect(c.shopping.map((r) => r.text)).toEqual(['Matches']);
		expect(c.attachments).toEqual([
			expect.objectContaining({
				id: manual.id,
				owner_id: water.id,
				filename: 'manual.txt',
				url: `/c/${collection.id}/files/${manual.id}`
			})
		]);
	});

	it('includes every collection the user is a member of, in their unit system', async () => {
		const a = await ownerWithCollection(ctx.svc, 'UTC', 'imperial');
		const viewer = await memberAccess(ctx.svc, a.collection.id, 'viewer');
		await createItem(ctx.svc, a.access, { name: 'Jug', unit: 'L', quantity: '4' });
		const user = await ctx.svc.db
			.selectFrom('users')
			.select(['id', 'name', 'unit_system'])
			.where('id', '=', viewer.userId)
			.executeTakeFirstOrThrow();
		const s = await buildSnapshot(ctx.svc, { ...user, unit_system: 'imperial' });
		expect(s.collections).toHaveLength(1);
		expect(s.collections[0].role).toBe('viewer');
		expect(s.collections[0].items[0].total).toEqual({ amount: 1.056688, unit: 'gal' });
	});
});
