import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createItem, updateItem } from '#lib/server/services/items.ts';
import { addBatch } from '#lib/server/services/batches.ts';
import { createTaxonomy, deleteTaxonomy } from '#lib/server/services/taxonomy.ts';
import { createPoint, recordInspection } from '#lib/server/services/inspections.ts';
import {
	createTemplate,
	deleteTemplate,
	getTemplate,
	listTemplates,
	updateTemplate
} from '#lib/server/services/templates.ts';
import { kitStatus } from '#lib/server/services/kits.ts';
import { useItem } from '#lib/server/services/usage.ts';
import { dashboard } from '#lib/server/services/dashboard.ts';
import { listTrash, purgeFromTrash, restoreFromTrash } from '#lib/server/services/trash.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';
import type { Access } from '#lib/server/services/context.ts';

describe('kit templates', () => {
	let ctx: TestCtx;
	let access: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc));
	});
	afterAll(async () => ctx.destroy());

	it('creates, lists, edits and validates templates and their lines', async () => {
		const light = await createTaxonomy(ctx.svc, access, 'tag', { name: 'light' });
		const t = await createTemplate(ctx.svc, access, {
			name: 'Kid go bag',
			description: 'per child',
			lines: [
				{ label: 'Flashlight', required_qty: '1', match: { tag: light.id } },
				{ label: 'Water', required_qty: '2', match: { nameContains: 'water' } }
			]
		});
		expect(t.lines.map((l) => [l.label, l.required_qty, l.sort_order])).toEqual([
			['Flashlight', 1, 0],
			['Water', 2, 1]
		]);
		expect(t.lines[0].match).toEqual({ tag: light.id });
		expect((await listTemplates(ctx.svc, access)).map((x) => x.name)).toContain('Kid go bag');

		const u = await updateTemplate(ctx.svc, access, t.id, {
			name: 'Kid go bag',
			lines: [{ label: 'Water', required_qty: '3', match: { nameContains: 'water' } }]
		});
		expect(u.lines.map((l) => [l.label, l.required_qty])).toEqual([['Water', 3]]);

		await expect(
			createTemplate(ctx.svc, access, {
				name: 'Bad',
				lines: [{ label: 'x', required_qty: '1', match: {} }]
			})
		).rejects.toMatchObject({ code: 'validation' });
		await expect(
			createTemplate(ctx.svc, access, {
				name: 'Bad',
				lines: [{ label: 'x', required_qty: '1', match: { tag: 'no-such-tag' } }]
			})
		).rejects.toMatchObject({ code: 'validation' });
		await expect(
			createTemplate(ctx.svc, access, {
				name: 'Bad',
				lines: [{ label: 'x', required_qty: '0', match: { nameContains: 'x' } }]
			})
		).rejects.toMatchObject({ code: 'validation' });
		const viewer = await memberAccess(ctx.svc, access.collectionId, 'viewer');
		await expect(createTemplate(ctx.svc, viewer, { name: 'V', lines: [] })).rejects.toMatchObject({
			code: 'forbidden'
		});
	});

	it('a trashed template stops counting; restore brings it back; purge unlinks kits', async () => {
		const t = await createTemplate(ctx.svc, access, {
			name: 'Car kit',
			lines: [{ label: 'Jumper cables', required_qty: '1', match: { nameContains: 'jumper' } }]
		});
		const kit = await createItem(ctx.svc, access, {
			name: 'Trunk bin',
			is_kit: '1',
			kit_template_id: t.id
		});
		expect((await kitStatus(ctx.svc, access, kit.id)).status).toBe('incomplete');
		await deleteTemplate(ctx.svc, access, t.id);
		expect(
			(await listTrash(ctx.svc, access)).some((e) => e.type === 'kit_template' && e.id === t.id)
		).toBe(true);
		expect((await kitStatus(ctx.svc, access, kit.id)).status).toBe('ok');
		await restoreFromTrash(ctx.svc, access, 'kit_template', t.id);
		expect((await getTemplate(ctx.svc, access, t.id)).lines).toHaveLength(1);
		expect((await kitStatus(ctx.svc, access, kit.id)).status).toBe('incomplete');
		await deleteTemplate(ctx.svc, access, t.id);
		await purgeFromTrash(ctx.svc, access, 'kit_template', t.id);
		const row = await ctx.svc.db
			.selectFrom('items')
			.select('kit_template_id')
			.where('id', '=', kit.id)
			.executeTakeFirstOrThrow();
		expect(row.kit_template_id).toBeNull();
	});
});

describe('kit status = worst of expired > incomplete > due > ok', () => {
	let ctx: TestCtx;
	let access: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access } = await ownerWithCollection(ctx.svc)); // today 2026-06-15 (Chicago)
	});
	afterAll(async () => ctx.destroy());

	async function goBag() {
		const t = await createTemplate(ctx.svc, access, {
			name: `Go bag ${Math.random()}`,
			lines: [
				{ label: 'Flashlight', required_qty: '1', match: { nameContains: 'flashlight' } },
				{ label: 'Water pouches', required_qty: '4', match: { nameContains: 'water' } }
			]
		});
		const kit = await createItem(ctx.svc, access, {
			name: 'Go bag',
			is_kit: '1',
			kit_template_id: t.id
		});
		return kit;
	}

	it('ok when every line is met with non-expired contents', async () => {
		const kit = await goBag();
		await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Flashlight',
			parent_item_id: kit.id,
			quantity: '1'
		});
		const water = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Water pouch',
			parent_item_id: kit.id,
			tracking: 'batched'
		});
		await addBatch(ctx.svc, access, water.id, { quantity: '4', printed_expiry: '2030-01-01' });
		const s = await kitStatus(ctx.svc, access, kit.id);
		expect(s.status).toBe('ok');
		expect(s.lines.map((l) => [l.label, l.have, l.required, l.met])).toEqual([
			['Flashlight', 1, 1, true],
			['Water pouches', 4, 4, true]
		]);
	});

	it('incomplete when a line is unmet; expired stock does not count toward a line', async () => {
		const kit = await goBag();
		await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Flashlight',
			parent_item_id: kit.id,
			quantity: '1'
		});
		const water = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Water pouch',
			parent_item_id: kit.id,
			tracking: 'batched'
		});
		await addBatch(ctx.svc, access, water.id, { quantity: '3', printed_expiry: '2030-01-01' });
		let s = await kitStatus(ctx.svc, access, kit.id);
		expect(s.status).toBe('incomplete');
		expect(s.lines.find((l) => l.label === 'Water pouches')).toMatchObject({ have: 3, met: false });

		// an expired batch makes the kit expired (worse than incomplete) and still doesn't count
		const old = await addBatch(ctx.svc, access, water.id, {
			quantity: '5',
			printed_expiry: '2026-06-14'
		});
		s = await kitStatus(ctx.svc, access, kit.id);
		expect(s.status).toBe('expired');
		expect(s.expired.map((b) => b.batch_id)).toEqual([old.id]);
		expect(s.lines.find((l) => l.label === 'Water pouches')).toMatchObject({ have: 3, met: false });

		// resolving it: record the disposal -> the expired flag clears, incomplete remains
		await useItem(ctx.svc, access, water.id, {
			reason: 'expired_disposed',
			lines: [{ batch_id: old.id, quantity: '5' }]
		});
		s = await kitStatus(ctx.svc, access, kit.id);
		expect(s.status).toBe('incomplete');
		expect(s.expired).toHaveLength(0);
	});

	it('expiring today is not expired yet', async () => {
		const kit = await createItem(ctx.svc, access, { name: 'Pouch', is_kit: '1' });
		const meds = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Aspirin',
			parent_item_id: kit.id,
			tracking: 'batched'
		});
		await addBatch(ctx.svc, access, meds.id, { quantity: '1', printed_expiry: '2026-06-15' });
		expect((await kitStatus(ctx.svc, access, kit.id)).status).toBe('ok');
	});

	it('due when a point on the kit or any content is due today or overdue', async () => {
		const kit = await createItem(ctx.svc, access, { name: 'Radio kit', is_kit: '1' });
		const radio = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Radio',
			parent_item_id: kit.id
		});
		const p = await createPoint(ctx.svc, access, radio.id, {
			name: 'Crank',
			interval_value: '1',
			interval_unit: 'months'
		});
		const s = await kitStatus(ctx.svc, access, kit.id);
		expect(s.status).toBe('due');
		expect(s.due.map((d) => d.point_id)).toEqual([p.id]);
		await recordInspection(ctx.svc, access, p.id, { result: 'ok' });
		expect((await kitStatus(ctx.svc, access, kit.id)).status).toBe('ok');
		const kp = await createPoint(ctx.svc, access, kit.id, {
			name: 'Repack',
			interval_value: '1',
			interval_unit: 'years'
		});
		expect((await kitStatus(ctx.svc, access, kit.id)).due.map((d) => d.point_id)).toEqual([kp.id]);
	});

	it('counts nested kit contents, ignores retired and trashed contents', async () => {
		const t = await createTemplate(ctx.svc, access, {
			name: 'Vehicle',
			lines: [{ label: 'Bandages', required_qty: '10', match: { nameContains: 'bandage' } }]
		});
		const outer = await createItem(ctx.svc, access, {
			name: 'Vehicle bag',
			is_kit: '1',
			kit_template_id: t.id
		});
		const inner = await createItem(ctx.svc, access, {
			name: 'First aid pouch',
			is_kit: '1',
			parent_item_id: outer.id
		});
		await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Bandages',
			parent_item_id: inner.id,
			quantity: '6'
		});
		const more = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Bandage roll',
			parent_item_id: outer.id,
			quantity: '4'
		});
		expect((await kitStatus(ctx.svc, access, outer.id)).status).toBe('ok');
		await updateItem(ctx.svc, access, more.id, {
			name: 'Bandage roll',
			parent_item_id: outer.id,
			quantity: '4',
			status: 'retired'
		});
		expect((await kitStatus(ctx.svc, access, outer.id)).lines[0]).toMatchObject({
			have: 6,
			met: false
		});
		// an expired batch in the inner kit marks the outer kit expired too
		const gauze = await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Gauze',
			parent_item_id: inner.id,
			tracking: 'batched'
		});
		await addBatch(ctx.svc, access, gauze.id, { quantity: '1', estimated_expiry: '2025-01-01' });
		expect((await kitStatus(ctx.svc, access, outer.id)).status).toBe('expired');
		expect((await kitStatus(ctx.svc, access, inner.id)).status).toBe('expired');
	});

	it('lists kits needing attention on the dashboard', async () => {
		const d = await dashboard(ctx.svc, access);
		const names = d.kits.map((k) => `${k.name}:${k.status}`);
		expect(names).toContain('Vehicle bag:expired');
		expect(names.every((n) => !n.endsWith(':ok'))).toBe(true);
	});

	it('a trashed tag or category matches nothing until it is restored', async () => {
		const tag = await createTaxonomy(ctx.svc, access, 'tag', { name: 'light-source' });
		const cat = await createTaxonomy(ctx.svc, access, 'category', { name: 'Lighting' });
		const t = await createTemplate(ctx.svc, access, {
			name: 'Light kit',
			lines: [
				{ label: 'By tag', required_qty: '1', match: { tag: tag.id } },
				{ label: 'By category', required_qty: '1', match: { category: cat.id } }
			]
		});
		const kit = await createItem(ctx.svc, access, {
			name: 'Light kit',
			is_kit: '1',
			kit_template_id: t.id
		});
		await createItem(ctx.svc, access, {
			consumable: true,
			name: 'Lantern',
			parent_item_id: kit.id,
			quantity: '1',
			tags: [tag.id],
			category_id: cat.id
		});
		const met = async () => (await kitStatus(ctx.svc, access, kit.id)).lines.map((l) => l.met);
		expect(await met()).toEqual([true, true]);
		await deleteTaxonomy(ctx.svc, access, 'tag', tag.id);
		await deleteTaxonomy(ctx.svc, access, 'category', cat.id);
		expect(await met()).toEqual([false, false]);
		await restoreFromTrash(ctx.svc, access, 'tag', tag.id);
		await restoreFromTrash(ctx.svc, access, 'category', cat.id);
		expect(await met()).toEqual([true, true]);
	});

	it('kitStatus refuses non-kits', async () => {
		const plain = await createItem(ctx.svc, access, { consumable: true, name: 'Rope' });
		await expect(kitStatus(ctx.svc, access, plain.id)).rejects.toMatchObject({
			code: 'validation'
		});
	});
});
