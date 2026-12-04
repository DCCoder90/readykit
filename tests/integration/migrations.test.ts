import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createTestDatabase, type TestDatabase } from '../helpers/db';
import { migrateToLatest } from '#lib/server/db/kysely.ts';
import { UNIT_SEED } from '#lib/server/db/units-seed.ts';
import { testDbKind } from '../services';

const TABLES = [
	'users',
	'sessions',
	'accounts',
	'verifications',
	'instance_settings',
	'collections',
	'memberships',
	'locations',
	'categories',
	'tags',
	'item_tags',
	'items',
	'batches',
	'kit_templates',
	'kit_template_lines',
	'inspection_points',
	'inspections',
	'usage',
	'item_barcodes',
	'units',
	'groups',
	'group_members',
	'attachments',
	'shopping_list',
	'history',
	'notifiers',
	'api_tokens',
	'search_documents',
	'saved_views'
];

describe(`migrations on ${testDbKind()}`, () => {
	let t: TestDatabase;
	beforeAll(async () => {
		t = await createTestDatabase();
	});
	afterAll(async () => t.destroy());

	it('uses the dialect under test', () => {
		expect(t.dialect).toBe(testDbKind());
	});

	it('creates every table of the v1 data model', async () => {
		const tables = (await t.db.introspection.getTables()).map((x) => x.name);
		for (const name of TABLES) expect(tables).toContain(name);
	});

	it('0002 adds users.prefs (text, not null, default {})', async () => {
		const users = (await t.db.introspection.getTables()).find((x) => x.name === 'users');
		const col = users?.columns.find((c) => c.name === 'prefs');
		expect(col).toMatchObject({ isNullable: false, hasDefaultValue: true });
		await t.db
			.insertInto('users')
			.values({
				id: 'u-prefs',
				name: 'P',
				email: 'p@example.test',
				email_verified: 0,
				image: null,
				unit_system: 'metric',
				is_instance_admin: 0,
				created_at: 'x',
				updated_at: 'x'
			})
			.execute();
		const row = await t.db
			.selectFrom('users')
			.select('prefs')
			.where('id', '=', 'u-prefs')
			.executeTakeFirstOrThrow();
		expect(row.prefs).toBe('{}');
	});

	it('0003 adds saved_views (personal, per user and collection)', async () => {
		const table = (await t.db.introspection.getTables()).find((x) => x.name === 'saved_views');
		expect(table?.columns.map((c) => c.name).sort()).toEqual([
			'collection_id',
			'created_at',
			'id',
			'name',
			'position',
			'query',
			'updated_at',
			'user_id'
		]);
		// (SQLite reports a text primary key as nullable, so the id is left out)
		expect(table?.columns.filter((c) => c.name !== 'id').every((c) => !c.isNullable)).toBe(true);
	});

	it('seeds the unit table', async () => {
		const units = await t.db.selectFrom('units').selectAll().orderBy('code').execute();
		expect(units).toHaveLength(UNIT_SEED.length);
		const gal = units.find((u) => u.code === 'gal');
		expect(gal?.to_base).toBeCloseTo(3785.411784, 6);
		expect(typeof gal?.to_base).toBe('number');
	});

	it('is idempotent', async () => {
		await migrateToLatest(t.db);
		const n = await t.db
			.selectFrom('units')
			.select(sql<number>`count(*)`.as('n'))
			.executeTakeFirstOrThrow();
		expect(n.n).toBe(UNIT_SEED.length);
	});

	it('round-trips portable types (text dates, integer booleans, double decimals)', async () => {
		const now = '2026-12-03T12:00:00.000Z';
		await t.db
			.insertInto('collections')
			.values({
				id: 'c1',
				name: 'Home',
				timezone: 'America/Chicago',
				default_unit_system: 'imperial',
				digest_time: '07:00',
				digest_days: 14,
				created_at: now,
				updated_at: now
			})
			.execute();
		await t.db
			.insertInto('locations')
			.values({
				id: 'l1',
				collection_id: 'c1',
				name: 'Garage',
				kind: 'room',
				label_slug: 'abc123',
				created_at: now,
				updated_at: now
			})
			.execute();
		await t.db
			.insertInto('items')
			.values({
				id: 'i1',
				collection_id: 'c1',
				name: 'Water',
				location_id: 'l1',
				unit: 'bottle',
				size_amount: 0.5,
				size_unit: 'L',
				tracking: 'simple',
				quantity: 2.75,
				status: 'active',
				restock_flag: 1,
				needs_first_test: 0,
				is_kit: 0,
				created_at: now,
				updated_at: now
			})
			.execute();
		const item = await t.db
			.selectFrom('items')
			.selectAll()
			.where('id', '=', 'i1')
			.executeTakeFirstOrThrow();
		expect(item.quantity).toBe(2.75);
		expect(item.size_amount).toBe(0.5);
		expect(item.restock_flag).toBe(1);
		expect(item.created_at).toBe(now);
		expect(item.deleted_at).toBeNull();
	});

	it('enforces foreign keys', async () => {
		const now = '2026-12-03T12:00:00.000Z';
		await expect(
			t.db
				.insertInto('items')
				.values({
					id: 'i2',
					collection_id: 'nope',
					name: 'x',
					unit: 'ea',
					tracking: 'simple',
					quantity: 0,
					status: 'active',
					restock_flag: 0,
					needs_first_test: 0,
					is_kit: 0,
					created_at: now,
					updated_at: now
				})
				.execute()
		).rejects.toThrow();
	});
});
