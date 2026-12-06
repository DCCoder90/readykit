/** CSV / JSON item import (D-108): plan, apply, matching, references, idempotence. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	applyImport,
	importInputFromCsv,
	importInputFromJson,
	planImport
} from '#lib/server/services/import.ts';
import { createItem, getItem, getItemDetail } from '#lib/server/services/items.ts';
import { listBatches } from '#lib/server/services/batches.ts';
import { createLocation } from '#lib/server/services/locations.ts';
import type { Access } from '#lib/server/services/context.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

const KIT_CSV = [
	'name,location,in_kit,category,tags,quantity,unit,tracking,expiry,consumable,is_kit,notes',
	'Camp kit,House / Garage shelf,,Gear,,1,ea,simple,,no,yes,Green duffel',
	'Tent stakes 9 in,,Camp kit,Camping,outdoor; spare,16,ea,simple,,yes,no,"Counted 8+8"',
	'Fuel canister,,Camp kit,Food,outdoor,2,ea,batched,2029-06-30,yes,no,',
	'Folding saw,,Camp kit,Equipment,,2,set,simple,,no,no,'
].join('\n');

describe('import', () => {
	let ctx: TestCtx;
	let owner: Access;
	const historyCount = async () =>
		Number(
			(
				await ctx.svc.db
					.selectFrom('history')
					.select((eb) => eb.fn.countAll<number>().as('n'))
					.where('collection_id', '=', owner.collectionId)
					.executeTakeFirstOrThrow()
			).n
		);

	beforeAll(async () => {
		ctx = await createTestCtx();
		owner = (await ownerWithCollection(ctx.svc)).access;
	});
	afterAll(async () => ctx.destroy());

	it('plans without writing: creates, new locations, categories and tags', async () => {
		const before = await historyCount();
		const plan = await planImport(ctx.svc, owner, importInputFromCsv(KIT_CSV));
		expect(plan.counts).toEqual({ create: 4, update: 0, unchanged: 0, error: 0 });
		expect(plan.new_locations).toEqual(['House', 'House / Garage shelf']);
		expect(plan.new_categories.sort()).toEqual(['Equipment', 'Gear', 'Food', 'Camping'].sort());
		expect(plan.new_tags.sort()).toEqual(['outdoor', 'spare']);
		expect(await historyCount()).toBe(before);
	});

	it('applies: a kit first, items inside it, a batch with its expiry', async () => {
		const plan = await applyImport(ctx.svc, owner, importInputFromCsv(KIT_CSV));
		expect(plan.counts.create).toBe(4);
		const [kitId, stakesId, fuelId] = plan.rows.map((r) => r.item_id as string);
		const kit = await getItemDetail(ctx.svc, owner, kitId);
		expect(kit.item).toMatchObject({ is_kit: 1, consumable: 0, notes: 'Green duffel' });
		expect(kit.locationPath.map((l) => l.name)).toEqual(['House', 'Garage shelf']);
		const stakes = await getItemDetail(ctx.svc, owner, stakesId);
		expect(stakes.item).toMatchObject({
			parent_item_id: kitId,
			location_id: null,
			quantity: 16,
			consumable: 1,
			notes: 'Counted 8+8'
		});
		expect(stakes.tags.map((t) => t.name).sort()).toEqual(['outdoor', 'spare']);
		expect(stakes.category?.name).toBe('Camping');
		const batches = await listBatches(ctx.svc, owner, fuelId);
		expect(batches).toMatchObject([{ quantity: 2, printed_expiry: '2029-06-30' }]);
	});

	it('importing the same file again changes nothing and adds no history', async () => {
		const before = await historyCount();
		const plan = await applyImport(ctx.svc, owner, importInputFromCsv(KIT_CSV));
		expect(plan.counts).toEqual({ create: 0, update: 0, unchanged: 4, error: 0 });
		expect(await historyCount()).toBe(before);
	});

	it('updates matched rows: only the columns present, by name + place or by id', async () => {
		const plan = await applyImport(
			ctx.svc,
			owner,
			importInputFromCsv('name,in_kit,quantity\nTent stakes 9 in,Camp kit,20\n')
		);
		expect(plan.rows[0]).toMatchObject({ action: 'update', changes: ['quantity'] });
		const stakes = await getItem(ctx.svc, owner, plan.rows[0].item_id as string);
		expect(stakes).toMatchObject({ quantity: 20, notes: 'Counted 8+8', consumable: 1 });

		const byId = await applyImport(
			ctx.svc,
			owner,
			importInputFromCsv(`id,name,notes\n${stakes.id},Tent stakes 9,\n`)
		);
		expect(byId.rows[0].changes.sort()).toEqual(['name', 'notes']);
		expect(await getItem(ctx.svc, owner, stakes.id)).toMatchObject({
			name: 'Tent stakes 9',
			notes: null,
			quantity: 20
		});
	});

	it('a batched item’s quantity is not changed by an update, with a note', async () => {
		const plan = await planImport(
			ctx.svc,
			owner,
			importInputFromCsv('name,in_kit,quantity\nFuel canister,Camp kit,5\n')
		);
		expect(plan.rows[0].action).toBe('unchanged');
		expect(plan.rows[0].notes.join()).toContain('batch');
	});

	it('an export imported back is all unchanged', async () => {
		// the export's own columns, including the ones the import ignores
		const items = await ctx.svc.db
			.selectFrom('items')
			.select(['id', 'name'])
			.where('collection_id', '=', owner.collectionId)
			.where('deleted_at', 'is', null)
			.execute();
		const csv =
			'﻿id,name,next_due,updated_at\r\n' +
			items.map((i) => `${i.id},"${i.name}",,2026-01-01`).join('\r\n') +
			'\r\n';
		const plan = await planImport(ctx.svc, owner, importInputFromCsv(csv));
		expect(plan.counts).toMatchObject({ unchanged: items.length, error: 0 });
		expect(plan.ignored_columns).toEqual(['next_due', 'updated_at']);
	});

	it('errors: unknown id, ambiguous match, bad values, duplicates; nothing is applied', async () => {
		const shed = await createLocation(ctx.svc, owner, { name: 'Shed' });
		await createItem(ctx.svc, owner, { name: 'Rake', location_id: shed.id });
		await createItem(ctx.svc, owner, { name: 'Rake', location_id: shed.id });
		const before = await historyCount();
		const csv = [
			'id,name,location,in_kit,quantity,consumable,is_kit,status,expiry',
			'nope,Ghost,,,,,,,',
			',Rake,Shed,,,,,,',
			',Lamp,Shed,,-1,,,,',
			',Lamp2,Shed,,,maybe,,,',
			',Box,Shed,,,yes,yes,,',
			',Thing,Shed,Camp kit,,,,,',
			',Thing2,,No such kit,,,,,',
			',Thing3,,,,,,lost,',
			',Thing4,,,,,,,31/12/2026',
			',Fresh,Shed,,1,,,,',
			',fresh,Shed,,2,,,,'
		].join('\n');
		const plan = await planImport(ctx.svc, owner, importInputFromCsv(csv));
		const errs = Object.fromEntries(plan.rows.map((r) => [r.line, r.errors.join(' | ')]));
		expect(errs[2]).toContain('no item with this id');
		expect(errs[3]).toContain('more than one item');
		expect(errs[4]).toContain('negative');
		expect(errs[5]).toContain('yes or no');
		expect(errs[6]).toContain('kit is not consumable');
		expect(errs[7]).toContain('not both');
		expect(errs[8]).toContain('no kit is named');
		expect(errs[9]).toContain('status');
		expect(errs[10]).toContain('YYYY-MM-DD');
		expect(plan.rows.find((r) => r.line === 11)?.action).toBe('create');
		expect(errs[12]).toContain('same item as line 11');
		await expect(applyImport(ctx.svc, owner, importInputFromCsv(csv))).rejects.toMatchObject({
			code: 'validation'
		});
		expect(await historyCount()).toBe(before);
	});

	it('rejects bad files: no name column, duplicate columns, unterminated quotes, empty', () => {
		expect(() => importInputFromCsv('title\nx')).toThrow(/name column/);
		expect(() => importInputFromCsv('name,Name\nx,y')).toThrow(/twice/);
		expect(() => importInputFromCsv('name\n"open')).toThrow(/quoted/);
		expect(() => importInputFromCsv('')).toThrow(/empty/);
		expect(() => importInputFromJson({ rows: [] })).toThrow(/non-empty/);
		expect(() => importInputFromJson({ rows: [{ qty: 1 }] })).toThrow(/name/);
	});

	it('JSON rows: arrays of tags and booleans become cells', async () => {
		const plan = await applyImport(
			ctx.svc,
			owner,
			importInputFromJson({
				rows: [{ name: 'Lantern', location: 'Shed', tags: ['camping', 'light'], consumable: false }]
			})
		);
		const lantern = await getItemDetail(ctx.svc, owner, plan.rows[0].item_id as string);
		expect(lantern.tags.map((t) => t.name).sort()).toEqual(['camping', 'light']);
		expect(lantern.item.consumable).toBe(0);
	});

	it('needs write access', async () => {
		const viewer = await memberAccess(ctx.svc, owner.collectionId, 'viewer');
		await expect(planImport(ctx.svc, viewer, importInputFromCsv('name\nx'))).rejects.toMatchObject({
			code: 'forbidden'
		});
	});
});
