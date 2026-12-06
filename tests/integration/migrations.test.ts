import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createTestDatabase, type TestDatabase } from '../helpers/db';
import { migrateToLatest } from '#lib/server/db/kysely.ts';
import { migrations } from '#lib/server/db/migrations/index.ts';
import type { Kysely } from 'kysely';
import { Migrator } from 'kysely/migration';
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
	it('0004 adds items.consumable and guesses it for existing items', async () => {
		const d = await createTestDatabase({ migrate: false });
		try {
			const migrator = new Migrator({
				db: d.db,
				provider: { getMigrations: () => Promise.resolve(migrations) }
			});
			const to3 = await migrator.migrateTo('0003_saved_views');
			expect(to3.error).toBeUndefined();
			// eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows shaped for schema 0003
			const db = d.db as unknown as Kysely<any>;
			const now = '2026-12-05T12:00:00.000Z';
			const stamp = { created_at: now, updated_at: now };
			await db
				.insertInto('collections')
				.values({
					id: 'c1',
					name: 'Home',
					timezone: 'UTC',
					default_unit_system: 'metric',
					digest_time: '07:00',
					digest_days: 14,
					...stamp
				})
				.execute();
			const item = (id: string, extra: Record<string, unknown> = {}) => ({
				id,
				collection_id: 'c1',
				name: id,
				unit: 'ea',
				tracking: 'simple',
				quantity: 1,
				status: 'active',
				restock_flag: 0,
				needs_first_test: 0,
				is_kit: 0,
				...stamp,
				...extra
			});
			await db
				.insertInto('items')
				.values([
					item('batched', { tracking: 'batched', quantity: 0 }),
					item('minimum', { min_quantity: 2 }),
					item('rotates', { rotate_window_days: 30 }),
					item('used'),
					item('plain'),
					item('kit', { is_kit: 1, tracking: 'batched' })
				])
				.execute();
			await db
				.insertInto('usage')
				.values({
					id: 'u1',
					collection_id: 'c1',
					item_id: 'used',
					quantity: 1,
					reason: 'trip',
					at: now,
					...stamp
				})
				.execute();
			await migrateToLatest(d.db);
			const rows = await d.db
				.selectFrom('items')
				.select(['id', 'consumable'])
				.orderBy('id')
				.execute();
			expect(Object.fromEntries(rows.map((r) => [r.id, r.consumable]))).toEqual({
				batched: 1,
				minimum: 1,
				rotates: 1,
				used: 1,
				plain: 0,
				kit: 0
			});
		} finally {
			await d.destroy();
		}
	});
	it('0005 rebuilds api_tokens with a nullable collection, keeping existing tokens', async () => {
		const d = await createTestDatabase({ migrate: false });
		try {
			const migrator = new Migrator({
				db: d.db,
				provider: { getMigrations: () => Promise.resolve(migrations) }
			});
			expect((await migrator.migrateTo('0004_item_consumable')).error).toBeUndefined();
			// eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows shaped for schema 0004
			const db = d.db as unknown as Kysely<any>;
			const now = '2026-12-06T12:00:00.000Z';
			await db
				.insertInto('users')
				.values({
					id: 'u1',
					name: 'Ann',
					email: 'ann@example.test',
					email_verified: 0,
					image: null,
					unit_system: 'metric',
					is_instance_admin: 0,
					prefs: '{}',
					created_at: now,
					updated_at: now
				})
				.execute();
			await db
				.insertInto('collections')
				.values({
					id: 'c1',
					name: 'Home',
					timezone: 'UTC',
					default_unit_system: 'metric',
					digest_time: '07:00',
					digest_days: 14,
					created_at: now,
					updated_at: now
				})
				.execute();
			const token = (id: string, collection: string | null) => ({
				id,
				user_id: 'u1',
				collection_id: collection,
				name: id,
				token_hash: `hash-${id}`,
				scope: 'read' as const,
				last_used_at: null,
				created_at: now,
				revoked_at: null
			});
			await db.insertInto('api_tokens').values(token('t1', 'c1')).execute();
			await migrateToLatest(d.db);
			const rows = await d.db.selectFrom('api_tokens').selectAll().execute();
			expect(rows).toEqual([token('t1', 'c1')]);
			await d.db.insertInto('api_tokens').values(token('t2', null)).execute();
			await expect(
				d.db
					.insertInto('api_tokens')
					.values({ ...token('t3', null), token_hash: 'hash-t2' })
					.execute()
			).rejects.toThrow();
		} finally {
			await d.destroy();
		}
	});
});
