/**
 * Backup / restore (PLAN › Backup / restore; Verification "Backup → restore across SQLite ↔ Postgres").
 * Round trips into the same and into the OTHER database engine, manifest validation, typed
 * confirmation before replacing data.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import zlib from 'node:zlib';
import tar from 'tar-stream';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	applyBackup,
	BACKUP_TABLES,
	REPLACE_PHRASE,
	stageBackup,
	fromBuffer,
	tableExpected,
	upgradeTables,
	writeBackup,
	type Tables
} from '#lib/server/services/backup.ts';
import { SCHEMA_VERSION } from '#lib/server/db/migrations/index.ts';
import { createLocation } from '#lib/server/services/locations.ts';
import { createItem, deleteItem } from '#lib/server/services/items.ts';
import { addBatch } from '#lib/server/services/batches.ts';
import { createTemplate } from '#lib/server/services/templates.ts';
import { createPoint, recordInspection } from '#lib/server/services/inspections.ts';
import { useItem } from '#lib/server/services/usage.ts';
import { addGroupMember, createGroup } from '#lib/server/services/groups.ts';
import { createTaxonomy } from '#lib/server/services/taxonomy.ts';
import { uploadAttachment } from '#lib/server/services/attachments.ts';
import { searchItemIds } from '#lib/server/services/search.ts';
import { kitStatus } from '#lib/server/services/kits.ts';
import { updatePrefs } from '#lib/server/services/prefs.ts';
import { createView } from '#lib/server/services/views.ts';
import { AppError } from '#lib/server/errors.ts';
import { newId } from '#lib/server/ids.ts';
import type { Svc } from '#lib/server/services/context.ts';
import { createTestCtx, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';
import { makeJpeg } from '../helpers/images.ts';
import { testDbKind } from '../services.ts';

const here = testDbKind();
const other = here === 'sqlite' ? 'postgres' : 'sqlite';
const BIG = 1024 ** 3;

let tmp: string;
const stageDir = () => path.join(tmp, newId());

/** A collection exercising every backed-up table. */
async function seed(ctx: TestCtx) {
	const { svc } = ctx;
	const { user, collection, access } = await ownerWithCollection(svc);
	await updatePrefs(svc, user.id, { theme: 'dark', accent: 'plum', nav: { pinned: ['items'] } });
	const now = svc.now().toISOString();
	await svc.db
		.insertInto('accounts')
		.values({
			id: newId(),
			account_id: user.id,
			provider_id: 'credential',
			user_id: user.id,
			access_token: null,
			refresh_token: null,
			id_token: null,
			access_token_expires_at: null,
			refresh_token_expires_at: null,
			scope: null,
			password: 'scrypt-hash-placeholder',
			created_at: now,
			updated_at: now
		})
		.execute();
	await svc.db
		.insertInto('sessions')
		.values({
			id: newId(),
			user_id: user.id,
			token: `t-${newId()}`,
			expires_at: '2099-01-01T00:00:00.000Z',
			ip_address: null,
			user_agent: null,
			created_at: now,
			updated_at: now
		})
		.execute();
	const house = await createLocation(svc, access, { name: 'House' });
	const pantry = await createLocation(svc, access, { name: 'Pantry', parent_id: house.id });
	const shelf = await createLocation(svc, access, { name: 'Top shelf', parent_id: pantry.id });
	const light = await createTaxonomy(svc, access, 'tag', { name: 'light' });
	const food = await createTaxonomy(svc, access, 'category', { name: 'Food' });
	const template = await createTemplate(svc, access, {
		name: 'Go bag',
		lines: [
			{ label: 'Flashlight', required_qty: '1', match: { tag: light.id } },
			{ label: 'Water', required_qty: '2', match: { nameContains: 'water' } }
		]
	});
	const kit = await createItem(svc, access, {
		name: 'Go bag',
		is_kit: '1',
		kit_template_id: template.id,
		location_id: house.id
	});
	await createItem(svc, access, {
		consumable: true,
		name: 'Torch',
		tag_ids: [light.id],
		parent_item_id: kit.id,
		quantity: '1'
	});
	const rice = await createItem(svc, access, {
		consumable: true,
		name: 'Rice 5 kg',
		tracking: 'batched',
		category_id: food.id,
		location_id: shelf.id,
		unit: 'kg',
		min_quantity: '20'
	});
	await addBatch(svc, access, rice.id, { quantity: '3', printed_expiry: '2030-01-01' });
	const b2 = await addBatch(svc, access, rice.id, {
		quantity: '2.5',
		printed_expiry: '2031-06-30'
	});
	await useItem(svc, access, rice.id, {
		reason: 'rotation',
		lines: [{ batch_id: b2.id, quantity: '0.5' }]
	});
	const water = await createItem(svc, access, {
		consumable: true,
		name: 'Water jug',
		quantity: '4',
		unit: 'L',
		location_id: pantry.id
	});
	const point = await createPoint(svc, access, kit.id, {
		name: 'Check bag',
		checklist: '- zippers',
		interval_value: '6',
		interval_unit: 'months'
	});
	await recordInspection(svc, access, point.id, { result: 'ok', notes: 'all good' });
	const g = await createGroup(svc, access, {
		name: 'Drinking water',
		display_unit: 'L',
		membership: 'manual',
		target_amount: '100'
	});
	await addGroupMember(svc, access, g.id, water.id);
	const photo = await uploadAttachment(svc, access, {
		owner_type: 'item',
		owner_id: rice.id,
		filename: 'rice.jpg',
		data: await makeJpeg(64, 48)
	});
	await uploadAttachment(svc, access, {
		owner_type: 'location',
		owner_id: pantry.id,
		filename: 'notes.txt',
		data: new TextEncoder().encode('pantry notes')
	});
	await createView(svc, access, { name: 'Kits only', query: 'kits=1' });
	const trashed = await createItem(svc, access, { consumable: true, name: 'Old radio' });
	await deleteItem(svc, access, trashed.id);
	return { user, collection, access, kit, rice, photo };
}

async function backupBytes(svc: Svc): Promise<Buffer> {
	const out = new PassThrough();
	const chunks: Buffer[] = [];
	out.on('data', (c: Buffer) => chunks.push(c));
	await writeBackup(svc, out);
	return Buffer.concat(chunks);
}

/** Every backed-up table, rows sorted, for comparison. */
async function dump(svc: Svc): Promise<Record<string, string[]>> {
	const out: Record<string, string[]> = {};
	for (const name of BACKUP_TABLES) {
		const { rows } = await sql<Record<string, unknown>>`select * from ${sql.table(name)}`.execute(
			svc.db
		);
		out[name] = rows
			.map((r) =>
				JSON.stringify(Object.fromEntries(Object.entries(r).sort(([a], [b]) => a.localeCompare(b))))
			)
			.sort();
	}
	return out;
}

async function readEntries(buf: Buffer): Promise<Map<string, Buffer>> {
	const extract = tar.extract();
	const entries = new Map<string, Buffer>();
	const done = (async () => {
		for await (const e of extract) {
			const parts: Buffer[] = [];
			for await (const c of e) parts.push(c as Buffer);
			entries.set(e.header.name, Buffer.concat(parts));
		}
	})();
	fromBuffer(buf).pipe(zlib.createGunzip()).pipe(extract);
	await done;
	return entries;
}

type Entry = { name: string; body?: Buffer | string; type?: 'file' | 'symlink' | 'directory' };
async function makeArchive(entries: Entry[]): Promise<Buffer> {
	const pack = tar.pack();
	const chunks: Buffer[] = [];
	const gz = pack.pipe(zlib.createGzip());
	gz.on('data', (c: Buffer) => chunks.push(c));
	const ended = new Promise((r) => gz.on('end', r));
	for (const e of entries) {
		if (e.type === 'symlink')
			pack.entry({ name: e.name, type: 'symlink', linkname: '/etc/passwd' });
		else if (e.type === 'directory') pack.entry({ name: e.name, type: 'directory' });
		else pack.entry({ name: e.name }, Buffer.from(e.body ?? ''));
	}
	pack.finalize();
	await ended;
	return Buffer.concat(chunks);
}

async function rearchive(
	buf: Buffer,
	change: (m: Map<string, Buffer>) => void,
	extra: Entry[] = []
): Promise<Buffer> {
	const entries = await readEntries(buf);
	change(entries);
	return makeArchive([...[...entries].map(([name, body]) => ({ name, body })), ...extra]);
}

async function expectRejected(svc: Svc, buf: Buffer, code: string, maxBytes = BIG) {
	const dir = stageDir();
	const err = await stageBackup(svc, fromBuffer(buf), dir, maxBytes).catch((e: unknown) => e);
	expect(err).toBeInstanceOf(AppError);
	expect((err as AppError).code).toBe(code);
	expect(fs.existsSync(dir)).toBe(false);
}

describe('backup / restore', () => {
	let src: TestCtx;
	let seeded: Awaited<ReturnType<typeof seed>>;
	let backup: Buffer;
	beforeAll(async () => {
		tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rk-restore-'));
		src = await createTestCtx();
		seeded = await seed(src);
		backup = await backupBytes(src.svc);
	});
	afterAll(async () => {
		await src.destroy();
		fs.rmSync(tmp, { recursive: true, force: true });
	});

	it('the archive holds a manifest, every table and every file', async () => {
		const entries = await readEntries(backup);
		const manifest = JSON.parse(entries.get('manifest.json')!.toString()) as Record<
			string,
			unknown
		>;
		expect(manifest).toMatchObject({
			format: 'readykit-backup',
			format_version: 1,
			schema_version: SCHEMA_VERSION,
			source_dialect: here,
			collections: [{ id: seeded.collection.id, name: 'Home' }],
			files: 3,
			missing_files: []
		});
		for (const t of BACKUP_TABLES) expect(entries.has(`tables/${t}.json`)).toBe(true);
		expect(entries.has('tables/sessions.json')).toBe(false);
		expect(entries.get(`files/${seeded.photo.storage_key}`)?.length).toBe(seeded.photo.size);
		expect([...entries.keys()].filter((k) => k.startsWith('files/'))).toHaveLength(3);
	});

	describe.each([
		['the same engine', here],
		['the other engine', other]
	] as const)('restores into %s', (_label, kind) => {
		let dst: TestCtx;
		beforeAll(async () => {
			dst = await createTestCtx({ kind });
		});
		afterAll(async () => dst.destroy());

		it(`${here} → ${kind}: identical rows, files, search and kit status`, async () => {
			const dir = stageDir();
			const summary = await stageBackup(dst.svc, fromBuffer(backup), dir, BIG);
			expect(summary).toMatchObject({ files: 3, missing_files: 0, upgraded_from: null });
			expect(summary.counts.items).toBe(5);
			// a fresh instance has no collections: no confirmation needed
			await applyBackup(dst.svc, dir, null);
			expect(fs.existsSync(dir)).toBe(false);

			expect(await dump(dst.svc)).toEqual(await dump(src.svc));
			expect(await dst.svc.db.selectFrom('sessions').selectAll().execute()).toEqual([]);
			const attachments = await dst.svc.db.selectFrom('attachments').selectAll().execute();
			for (const a of attachments) {
				expect(await dst.svc.storage.get(a.storage_key)).toEqual(
					await src.svc.storage.get(a.storage_key)
				);
				if (a.thumb_key) expect(await dst.svc.storage.exists(a.thumb_key)).toBe(true);
			}
			expect(await searchItemIds(dst.svc, seeded.access, 'rice')).toEqual([seeded.rice.id]);
			expect(await searchItemIds(dst.svc, seeded.access, 'radio')).toEqual([]);
			expect(await kitStatus(dst.svc, seeded.access, seeded.kit.id)).toEqual(
				await kitStatus(src.svc, seeded.access, seeded.kit.id)
			);

			// and back again: a backup of the restored instance restores to the same data
			const again = await backupBytes(dst.svc);
			const back = await createTestCtx({ kind: here });
			try {
				const d2 = stageDir();
				await stageBackup(back.svc, fromBuffer(again), d2, BIG);
				await applyBackup(back.svc, d2, null);
				expect(await dump(back.svc)).toEqual(await dump(src.svc));
			} finally {
				await back.destroy();
			}
		});
	});

	/** The backup as an older schema wrote it: no saved_views (0003), and for 0001 no users.prefs. */
	const olderBackup = (version: '0001_init' | '0002_user_prefs') =>
		rearchive(backup, (m) => {
			const manifest = JSON.parse(m.get('manifest.json')!.toString()) as {
				tables: Record<string, number>;
			};
			const { saved_views: _gone, ...tables } = manifest.tables;
			m.set(
				'manifest.json',
				Buffer.from(JSON.stringify({ ...manifest, tables, schema_version: version }))
			);
			m.delete('tables/saved_views.json');
			if (version === '0001_init') {
				const users = JSON.parse(m.get('tables/users.json')!.toString()) as Record<
					string,
					unknown
				>[];
				m.set(
					'tables/users.json',
					Buffer.from(JSON.stringify(users.map(({ prefs: _drop, ...u }) => u)))
				);
			}
		});

	describe.each([
		['0001_init', here],
		['0001_init', other],
		['0002_user_prefs', here],
		['0002_user_prefs', other]
	] as const)('a backup made with schema %s', (version, kind) => {
		it(`${here} → ${kind}: is upgraded and restored (default prefs, no saved views)`, async () => {
			const old = await olderBackup(version);
			const dst = await createTestCtx({ kind });
			try {
				const dir = stageDir();
				const summary = await stageBackup(dst.svc, fromBuffer(old), dir, BIG);
				expect(summary.upgraded_from).toBe(version);
				expect(summary.counts.saved_views).toBe(0);
				await applyBackup(dst.svc, dir, null);
				const users = await dst.svc.db.selectFrom('users').select(['id', 'prefs']).execute();
				const [want, got] = [await dump(src.svc), await dump(dst.svc)];
				if (version === '0001_init') {
					expect(users).toEqual([{ id: seeded.user.id, prefs: '{}' }]);
					delete (want as Partial<typeof want>).users;
					delete (got as Partial<typeof got>).users;
				}
				expect(got.saved_views).toEqual([]);
				expect(want.saved_views).toHaveLength(1);
				delete (want as Partial<typeof want>).saved_views;
				delete (got as Partial<typeof got>).saved_views;
				expect(got).toEqual(want);
			} finally {
				await dst.destroy();
			}
		});
	});

	it('a table is only optional in backups older than the migration that added it', () => {
		expect(tableExpected('saved_views', '0001_init')).toBe(false);
		expect(tableExpected('saved_views', '0002_user_prefs')).toBe(false);
		expect(tableExpected('saved_views', '0003_saved_views')).toBe(true);
		expect(tableExpected('users', '0001_init')).toBe(true);
	});

	it('replacing existing data needs the typed confirmation, then removes the old data and files', async () => {
		const dst = await createTestCtx();
		try {
			const old = await ownerWithCollection(dst.svc);
			const oldFile = await uploadAttachment(dst.svc, old.access, {
				owner_type: 'location',
				owner_id: (await createLocation(dst.svc, old.access, { name: 'Garage' })).id,
				filename: 'old.txt',
				data: new TextEncoder().encode('old')
			});
			const dir = stageDir();
			await stageBackup(dst.svc, fromBuffer(backup), dir, BIG);
			await expect(applyBackup(dst.svc, dir, null)).rejects.toMatchObject({
				code: 'instance_not_empty'
			});
			await expect(applyBackup(dst.svc, dir, 'replace it')).rejects.toMatchObject({
				code: 'confirmation_mismatch'
			});
			// nothing changed so far
			expect(await dst.svc.storage.exists(oldFile.storage_key)).toBe(true);
			expect(await dst.svc.db.selectFrom('collections').select('id').execute()).toEqual([
				{ id: old.collection.id }
			]);

			await applyBackup(dst.svc, dir, REPLACE_PHRASE);
			expect(await dump(dst.svc)).toEqual(await dump(src.svc));
			expect(await dst.svc.storage.exists(oldFile.storage_key)).toBe(false);
		} finally {
			await dst.destroy();
		}
	});

	it('a backup whose rows do not fit together is refused and the data is left untouched', async () => {
		const dst = await createTestCtx();
		try {
			const mine = await ownerWithCollection(dst.svc);
			const broken = await rearchive(backup, (m) => {
				const items = JSON.parse(m.get('tables/items.json')!.toString()) as Record<
					string,
					unknown
				>[];
				items[0].location_id = 'no-such-location';
				m.set('tables/items.json', Buffer.from(JSON.stringify(items)));
			});
			const dir = stageDir();
			await stageBackup(dst.svc, fromBuffer(broken), dir, BIG);
			await expect(applyBackup(dst.svc, dir, REPLACE_PHRASE)).rejects.toMatchObject({
				code: 'invalid_backup'
			});
			expect(await dst.svc.db.selectFrom('collections').select('id').execute()).toEqual([
				{ id: mine.collection.id }
			]);
		} finally {
			await dst.destroy();
		}
	});

	it('a file already missing from storage is recorded in the manifest and does not block a restore', async () => {
		const ctx = await createTestCtx();
		try {
			const { access } = await ownerWithCollection(ctx.svc);
			const loc = await createLocation(ctx.svc, access, { name: 'Attic' });
			const a = await uploadAttachment(ctx.svc, access, {
				owner_type: 'location',
				owner_id: loc.id,
				filename: 'gone.txt',
				data: new TextEncoder().encode('x')
			});
			await ctx.svc.storage.delete(a.storage_key);
			const buf = await backupBytes(ctx.svc);
			const dst = await createTestCtx();
			try {
				const dir = stageDir();
				const summary = await stageBackup(dst.svc, fromBuffer(buf), dir, BIG);
				expect(summary).toMatchObject({ files: 0, missing_files: 1 });
				expect(summary.manifest.missing_files).toEqual([a.storage_key]);
				await applyBackup(dst.svc, dir, null);
				expect(await dst.svc.db.selectFrom('attachments').select('id').execute()).toEqual([
					{ id: a.id }
				]);
			} finally {
				await dst.destroy();
			}
		} finally {
			await ctx.destroy();
		}
	});

	describe('manifest and archive validation', () => {
		const manifestOf = (m: Map<string, Buffer>) =>
			JSON.parse(m.get('manifest.json')!.toString()) as Record<string, unknown>;
		const setManifest = (m: Map<string, Buffer>, patch: Record<string, unknown>) =>
			m.set('manifest.json', Buffer.from(JSON.stringify({ ...manifestOf(m), ...patch })));

		it('not a gzip / tar at all', async () => {
			await expectRejected(src.svc, Buffer.from('hello'), 'invalid_backup');
		});
		it('no manifest', async () => {
			await expectRejected(
				src.svc,
				await rearchive(backup, (m) => m.delete('manifest.json')),
				'invalid_backup'
			);
		});
		it('wrong format name', async () => {
			await expectRejected(
				src.svc,
				await rearchive(backup, (m) => setManifest(m, { format: 'homebox' })),
				'invalid_backup'
			);
		});
		it('newer format version', async () => {
			await expectRejected(
				src.svc,
				await rearchive(backup, (m) => setManifest(m, { format_version: 2 })),
				'backup_version_unsupported'
			);
		});
		it('unknown (newer) schema version', async () => {
			await expectRejected(
				src.svc,
				await rearchive(backup, (m) => setManifest(m, { schema_version: '9999_future' })),
				'backup_version_unsupported'
			);
		});
		it('row count differs from the manifest', async () => {
			await expectRejected(
				src.svc,
				await rearchive(backup, (m) =>
					setManifest(m, { tables: { ...(manifestOf(m).tables as object), items: 99 } })
				),
				'invalid_backup'
			);
		});
		it('a table file is missing', async () => {
			await expectRejected(
				src.svc,
				await rearchive(backup, (m) => m.delete('tables/batches.json')),
				'invalid_backup'
			);
		});
		it('a current-schema backup without a table added since 0001 (saved_views)', async () => {
			await expectRejected(
				src.svc,
				await rearchive(backup, (m) => {
					const { saved_views: _gone, ...tables } = manifestOf(m).tables as Record<string, number>;
					setManifest(m, { tables });
					m.delete('tables/saved_views.json');
				}),
				'invalid_backup'
			);
		});
		it('unknown table', async () => {
			await expectRejected(
				src.svc,
				await rearchive(backup, () => undefined, [{ name: 'tables/sessions.json', body: '[]' }]),
				'invalid_backup'
			);
		});
		it('unknown column', async () => {
			await expectRejected(
				src.svc,
				await rearchive(backup, (m) => {
					const rows = JSON.parse(m.get('tables/tags.json')!.toString()) as object[];
					m.set(
						'tables/tags.json',
						Buffer.from(JSON.stringify(rows.map((r) => ({ ...r, evil: 1 }))))
					);
				}),
				'invalid_backup'
			);
		});
		it('non-scalar values', async () => {
			await expectRejected(
				src.svc,
				await rearchive(backup, (m) => {
					const rows = JSON.parse(m.get('tables/tags.json')!.toString()) as object[];
					m.set(
						'tables/tags.json',
						Buffer.from(JSON.stringify(rows.map((r) => ({ ...r, name: { x: 1 } }))))
					);
				}),
				'invalid_backup'
			);
		});
		it('collections in the manifest do not match the data', async () => {
			await expectRejected(
				src.svc,
				await rearchive(backup, (m) => setManifest(m, { collections: [] })),
				'invalid_backup'
			);
		});
		it('an attachment file is missing', async () => {
			await expectRejected(
				src.svc,
				await rearchive(backup, (m) => m.delete(`files/${seeded.photo.storage_key}`)),
				'invalid_backup'
			);
		});
		it('path traversal, absolute paths, links, directories and duplicates', async () => {
			for (const extra of [
				[{ name: 'files/../../evil.txt', body: 'x' }],
				[{ name: '/etc/evil', body: 'x' }],
				[{ name: 'files/link', type: 'symlink' as const }],
				[{ name: 'files/dir/', type: 'directory' as const }],
				[{ name: 'manifest.json', body: '{}' }],
				[{ name: 'notes.txt', body: 'x' }]
			])
				await expectRejected(
					src.svc,
					await rearchive(backup, () => undefined, extra),
					'invalid_backup'
				);
		});
		it('an archive that unpacks larger than the limit (decompression bomb)', async () => {
			const bomb = await rearchive(backup, () => undefined, [
				{ name: 'files/zeros.bin', body: Buffer.alloc(8 * 1024 * 1024) }
			]);
			expect(bomb.length).toBeLessThan(backup.length + 64 * 1024);
			await expectRejected(src.svc, bomb, 'invalid_backup', 4 * 1024 * 1024);
		});
	});

	it('older schemas are upgraded forward step by step; gaps are refused', () => {
		const empty = Object.fromEntries(BACKUP_TABLES.map((t) => [t, []])) as unknown as Tables;
		const withTag =
			(n: string) =>
			(t: Tables): Tables => ({
				...t,
				tags: [...t.tags, { id: n, name: n }]
			});
		const order = ['0001', '0002', '0003'];
		const out = upgradeTables(empty, '0001', { '0002': withTag('a'), '0003': withTag('b') }, order);
		expect(out.tags.map((r) => r.id)).toEqual(['a', 'b']);
		expect(upgradeTables(empty, '0003', {}, order)).toBe(empty);
		expect(() => upgradeTables(empty, '0001', { '0003': withTag('b') }, order)).toThrow(
			/no upgrade to 0002/
		);
		expect(() => upgradeTables(empty, 'zzz', {}, order)).toThrow(AppError);
	});
	it('backups from before 0004 get the same consumable guess as the migration', () => {
		const empty = Object.fromEntries(BACKUP_TABLES.map((t) => [t, []])) as unknown as Tables;
		const item = (id: string, extra: Record<string, string | number | null> = {}) => ({
			id,
			is_kit: 0,
			tracking: 'simple',
			min_quantity: null,
			rotate_window_days: null,
			...extra
		});
		const out = upgradeTables(
			{
				...empty,
				items: [
					item('batched', { tracking: 'batched' }),
					item('minimum', { min_quantity: 1 }),
					item('rotates', { rotate_window_days: 10 }),
					item('used'),
					item('plain'),
					item('kit', { is_kit: 1, tracking: 'batched' })
				],
				usage: [{ id: 'u1', item_id: 'used' }]
			},
			'0003_saved_views'
		);
		expect(Object.fromEntries(out.items.map((i) => [i.id, i.consumable]))).toEqual({
			batched: 1,
			minimum: 1,
			rotates: 1,
			used: 1,
			plain: 0,
			kit: 0
		});
	});
});
