/**
 * Manual backup / restore (PLAN › Backup / restore).
 *
 * A backup is one `.readykit.tar.gz`:
 *   manifest.json          format, app + schema version, created_at, collections, row counts
 *   tables/<table>.json    every table as a JSON array of rows (DB-agnostic: text / numbers / null)
 *   files/<storage key>    every attachment file and thumbnail
 *
 * Restoring is two steps: `stageBackup` unpacks and validates the upload into a staging directory and
 * returns a summary to show; `applyBackup` replaces everything in one transaction. Into an instance
 * that already has data only after the typed confirmation (D-63…D-68).
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable, Transform, type Writable } from 'node:stream';
import zlib from 'node:zlib';
import tar from 'tar-stream';
import { z } from 'zod';
import type { Kysely } from 'kysely';
import pkg from '../../../../package.json';
import { migrations, SCHEMA_VERSION } from '../db/migrations/index.ts';
import type { DB } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { assertKey } from '../storage/index.ts';
import { nowIso, tx, type Svc } from './context.ts';
import { linkHistoryRows } from './inspection-history-link.ts';
import { reindexAll } from './search.ts';

export const BACKUP_FORMAT = 'readykit-backup';
export const BACKUP_FORMAT_VERSION = 1;
/** The phrase an admin types to replace an instance that already has data. */
export const REPLACE_PHRASE = 'REPLACE';

/**
 * Tables in a backup, in insert order (parents before children). Not included: sessions and
 * verifications (everyone signs in again after a restore) and search_documents (rebuilt).
 */
export const BACKUP_TABLES = [
	'users',
	'accounts',
	'instance_settings',
	'units',
	'collections',
	'memberships',
	'locations',
	'categories',
	'tags',
	'kit_templates',
	'kit_template_lines',
	'items',
	'item_tags',
	'batches',
	'inspection_points',
	'inspections',
	'usage',
	'item_barcodes',
	'groups',
	'group_members',
	'attachments',
	'shopping_list',
	'history',
	'notifiers',
	'api_tokens',
	'saved_views'
] as const satisfies readonly (keyof DB)[];
export type BackupTable = (typeof BACKUP_TABLES)[number];

/**
 * The migration that added a backed-up table (tables of `0001_init` are not listed). A backup made
 * with an older schema has no file for such a table and is read as having none of its rows; a
 * backup made at or after that migration must include it.
 */
export const TABLE_SINCE: Partial<Record<BackupTable, string>> = {
	saved_views: '0003_saved_views'
};

/** Whether a backup made at schema `version` must contain `table`. */
export function tableExpected(
	table: BackupTable,
	version: string,
	order: string[] = Object.keys(migrations)
): boolean {
	const since = TABLE_SINCE[table];
	return !since || order.indexOf(version) >= order.indexOf(since);
}
const CLEARED_TABLES = ['sessions', 'verifications', 'search_documents'] as const;

/** Self-referencing tables: a parent row must be inserted before its children. */
const SELF_REF: Partial<Record<BackupTable, string>> = {
	locations: 'parent_id',
	items: 'parent_item_id'
};

type Value = string | number | null;
export type BackupRow = Record<string, Value>;
export type Tables = Record<BackupTable, BackupRow[]>;

const manifestSchema = z.object({
	format: z.literal(BACKUP_FORMAT),
	format_version: z.number().int(),
	app_version: z.string(),
	schema_version: z.string(),
	source_dialect: z.enum(['sqlite', 'postgres']),
	created_at: z.string(),
	collections: z.array(z.object({ id: z.string(), name: z.string() })),
	tables: z.record(z.string(), z.number().int().min(0)),
	files: z.number().int().min(0),
	/** attachment files that were already missing from storage when the backup was made */
	missing_files: z.array(z.string())
});
export type Manifest = z.infer<typeof manifestSchema>;

export interface BackupSummary {
	manifest: Manifest;
	/** set when the backup was made with an older schema and its rows were upgraded */
	upgraded_from: string | null;
	counts: Record<string, number>;
	files: number;
	missing_files: number;
}

/**
 * Upgraders for backups made with an older schema: keyed by migration name, each turns rows shaped
 * for the previous schema into rows for that migration's schema. Add one with every migration that
 * changes a backed-up table, and one (an identity) for migrations that change none.
 */
export type Upgrader = (tables: Tables) => Tables;
export const BACKUP_UPGRADES: Record<string, Upgrader> = {
	// users.prefs (JSON text, '{}' = all defaults)
	'0002_user_prefs': (t) => ({
		...t,
		users: t.users.map((u) => ({ ...u, prefs: u.prefs ?? '{}' }))
	}),
	// new table saved_views: older backups have none (see TABLE_SINCE)
	'0003_saved_views': (t) => ({ ...t, saved_views: t.saved_views ?? [] }),
	// items.consumable: the same guess as the migration
	'0004_item_consumable': (t) => {
		const used = new Set(t.usage.map((u) => u.item_id));
		return {
			...t,
			items: t.items.map((i) => ({
				...i,
				consumable:
					i.consumable ??
					(!Number(i.is_kit) &&
					(i.tracking === 'batched' ||
						i.min_quantity != null ||
						i.rotate_window_days != null ||
						used.has(i.id))
						? 1
						: 0)
			}))
		};
	},
	// api_tokens.collection_id became nullable: existing rows keep their collection
	'0005_account_tokens': (t) => t,
	// history inspect entries gain inspection_id: the same links as the migration
	'0006_history_inspection_ids': (t) => ({
		...t,
		history: linkHistoryRows(t.history, t.inspections, t.inspection_points)
	})
};

/** Rows of a backup made at `from`, brought forward to the current schema. */
export function upgradeTables(
	tables: Tables,
	from: string,
	upgrades: Record<string, Upgrader> = BACKUP_UPGRADES,
	order: string[] = Object.keys(migrations)
): Tables {
	const at = order.indexOf(from);
	if (at === -1) throw new AppError('backup_version_unsupported', `unknown schema version ${from}`);
	let out = tables;
	for (const step of order.slice(at + 1)) {
		const up = upgrades[step];
		if (!up) throw new AppError('backup_version_unsupported', `no upgrade to ${step}`);
		out = up(out);
	}
	return out;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- table names are dynamic here; rows are validated against the live columns instead
type AnyDb = Kysely<any>;
const anyDb = (db: Kysely<DB>) => db as unknown as AnyDb;

function invalid(message: string): never {
	throw new AppError('invalid_backup', message);
}

// ---------------------------------------------------------------- export

/** Writes a complete backup (tar.gz) to `out`. Reads all tables in one consistent snapshot. */
export async function writeBackup(svc: Svc, out: Writable): Promise<Manifest> {
	const read = async (s: Svc) => {
		const t = {} as Tables;
		for (const name of BACKUP_TABLES)
			t[name] = await anyDb(s.db).selectFrom(name).selectAll().execute();
		return t;
	};
	const tables =
		svc.dialect === 'postgres'
			? await svc.db
					.transaction()
					.setIsolationLevel('repeatable read')
					.execute((trx) => read({ ...svc, db: trx }))
			: await tx(svc, read);

	const keys = fileKeys(tables.attachments);
	const files: [string, Uint8Array][] = [];
	const missing: string[] = [];
	for (const key of keys) {
		const body = await svc.storage.get(key);
		if (body) files.push([key, body]);
		else missing.push(key);
	}
	const manifest: Manifest = {
		format: BACKUP_FORMAT,
		format_version: BACKUP_FORMAT_VERSION,
		app_version: pkg.version,
		schema_version: SCHEMA_VERSION,
		source_dialect: svc.dialect,
		created_at: nowIso(svc),
		collections: tables.collections.map((c) => ({ id: String(c.id), name: String(c.name) })),
		tables: Object.fromEntries(BACKUP_TABLES.map((n) => [n, tables[n].length])),
		files: files.length,
		missing_files: missing
	};

	const pack = tar.pack();
	const gzip = zlib.createGzip();
	const done = pipeline(pack, gzip, out);
	const add = (name: string, body: Uint8Array | string) =>
		new Promise<void>((resolve, reject) =>
			pack.entry({ name, mtime: new Date(manifest.created_at) }, Buffer.from(body), (e) =>
				e ? reject(e) : resolve()
			)
		);
	await add('manifest.json', JSON.stringify(manifest, null, 2));
	for (const name of BACKUP_TABLES) await add(`tables/${name}.json`, JSON.stringify(tables[name]));
	for (const [key, body] of files) await add(`files/${key}`, body);
	pack.finalize();
	await done;
	return manifest;
}

function fileKeys(attachments: BackupRow[]): string[] {
	const keys = new Set<string>();
	for (const a of attachments) {
		if (typeof a.storage_key === 'string') keys.add(a.storage_key);
		if (typeof a.thumb_key === 'string') keys.add(a.thumb_key);
	}
	return [...keys];
}

// ---------------------------------------------------------------- import

const ENTRY = /^(manifest\.json|tables\/([a-z_]+)\.json|files\/(.+))$/;

/**
 * Unpacks an uploaded backup into `stageDir` (which must not exist) and validates it. Throws
 * `invalid_backup` / `backup_version_unsupported`; the staging directory is removed on failure.
 * `maxBytes` caps the unpacked size (protects against decompression bombs).
 */
export async function stageBackup(
	svc: Svc,
	input: Readable,
	stageDir: string,
	maxBytes: number
): Promise<BackupSummary> {
	await fsp.mkdir(stageDir, { recursive: false });
	try {
		await unpack(input, stageDir, maxBytes);
		return (await loadStaged(svc, stageDir)).summary;
	} catch (e) {
		await fsp.rm(stageDir, { recursive: true, force: true });
		if (e instanceof AppError) throw e;
		invalid(e instanceof Error ? e.message : String(e));
	}
}

async function unpack(input: Readable, stageDir: string, maxBytes: number): Promise<void> {
	const extract = tar.extract();
	const seen = new Set<string>();
	let total = 0;
	// settle-only promise: errors of the gunzip/tar stream surface through the loop or below
	const reading = pipeline(input, zlib.createGunzip(), extract).then(
		() => null,
		(e: unknown) => e
	);
	try {
		await readEntries();
	} catch (e) {
		input.destroy();
		extract.destroy();
		// an over-limit upload fails the input stream with its own error; prefer that one
		const cause = await reading;
		throw cause instanceof AppError ? cause : e;
	}
	const failed = await reading;
	if (failed) throw failed instanceof Error ? failed : new AppError('invalid_backup');

	async function readEntries() {
		for await (const entry of extract) {
			const { name, type } = entry.header;
			const m = ENTRY.exec(name);
			if (type !== 'file' || !m) invalid(`unexpected entry ${name}`);
			if (seen.has(name)) invalid(`duplicate entry ${name}`);
			seen.add(name);
			if (m[2] && !(BACKUP_TABLES as readonly string[]).includes(m[2]))
				invalid(`unknown table ${m[2]}`);
			if (m[3]) {
				try {
					assertKey(m[3]);
				} catch {
					invalid(`bad file name ${name}`);
				}
			}
			const dest = path.join(stageDir, ...name.split('/'));
			await fsp.mkdir(path.dirname(dest), { recursive: true });
			const counter = new Transform({
				transform(chunk: Buffer, _enc, cb) {
					total += chunk.length;
					if (total > maxBytes) cb(new AppError('invalid_backup', 'backup unpacks too large'));
					else cb(null, chunk);
				}
			});
			await pipeline(entry, counter, fs.createWriteStream(dest));
		}
	}
}

interface Staged {
	summary: BackupSummary;
	tables: Tables;
	stageDir: string;
}

async function readJson(file: string): Promise<unknown> {
	try {
		return JSON.parse(await fsp.readFile(file, 'utf8'));
	} catch {
		invalid(`unreadable ${path.basename(file)}`);
	}
}

/** Reads and validates a staged backup, upgrading older schemas. */
async function loadStaged(svc: Svc, stageDir: string): Promise<Staged> {
	const parsed = manifestSchema.safeParse(await readJson(path.join(stageDir, 'manifest.json')));
	if (!parsed.success) invalid('manifest.json is missing or malformed');
	const manifest = parsed.data;
	if (manifest.format_version !== BACKUP_FORMAT_VERSION)
		throw new AppError('backup_version_unsupported', `format ${manifest.format_version}`);
	const order = Object.keys(migrations);
	if (!order.includes(manifest.schema_version))
		throw new AppError('backup_version_unsupported', `schema ${manifest.schema_version}`);

	const raw = {} as Tables;
	for (const name of BACKUP_TABLES) {
		if (manifest.tables[name] === undefined) {
			// a table added after this backup's schema: it had no rows then
			if (!tableExpected(name, manifest.schema_version, order)) {
				raw[name] = [];
				continue;
			}
			invalid(`manifest lists no ${name}`);
		}
		const rows = await readJson(path.join(stageDir, 'tables', `${name}.json`));
		if (!Array.isArray(rows)) invalid(`${name}.json is not a list of rows`);
		if (rows.length !== manifest.tables[name])
			invalid(`${name}: ${rows.length} rows, manifest says ${manifest.tables[name]}`);
		for (const r of rows) {
			if (typeof r !== 'object' || r === null || Array.isArray(r)) invalid(`${name}: bad row`);
			for (const v of Object.values(r as object))
				if (v !== null && typeof v !== 'string' && typeof v !== 'number')
					invalid(`${name}: bad value`);
		}
		raw[name] = rows as BackupRow[];
	}
	for (const name of Object.keys(manifest.tables))
		if (!(BACKUP_TABLES as readonly string[]).includes(name)) invalid(`unknown table ${name}`);

	const upgraded = manifest.schema_version !== SCHEMA_VERSION;
	const tables = upgraded ? upgradeTables(raw, manifest.schema_version) : raw;

	// every column must exist in this schema
	const live = await svc.db.introspection.getTables();
	for (const name of BACKUP_TABLES) {
		const cols = new Set(live.find((t) => t.name === name)?.columns.map((c) => c.name));
		for (const r of tables[name])
			for (const c of Object.keys(r)) if (!cols.has(c)) invalid(`${name}: unknown column ${c}`);
	}

	const ids = tables.collections.map((c) => c.id).sort();
	if (JSON.stringify(ids) !== JSON.stringify(manifest.collections.map((c) => c.id).sort()))
		invalid('manifest collections do not match the data');

	const missing = new Set(manifest.missing_files);
	let files = 0;
	for (const key of fileKeys(tables.attachments)) {
		if (missing.has(key)) continue;
		try {
			assertKey(key);
		} catch {
			invalid(`bad storage key ${key}`);
		}
		if (!fs.existsSync(path.join(stageDir, 'files', ...key.split('/'))))
			invalid(`file ${key} is missing`);
		files++;
	}
	return {
		stageDir,
		tables,
		summary: {
			manifest,
			upgraded_from: upgraded ? manifest.schema_version : null,
			counts: Object.fromEntries(BACKUP_TABLES.map((n) => [n, tables[n].length])),
			files,
			missing_files: missing.size
		}
	};
}

/** Summary of an already staged backup (for the confirmation page). */
export async function stagedSummary(svc: Svc, stageDir: string): Promise<BackupSummary> {
	return (await loadStaged(svc, stageDir)).summary;
}

/** True when the instance holds no collections yet (only accounts/settings). */
export async function instanceIsEmpty(svc: Svc): Promise<boolean> {
	const row = await svc.db.selectFrom('collections').select('id').limit(1).executeTakeFirst();
	return !row;
}

function parentsFirst(rows: BackupRow[], col: string): BackupRow[] {
	const byId = new Map(rows.map((r) => [r.id, r]));
	const out: BackupRow[] = [];
	const placed = new Set<Value>();
	const visiting = new Set<Value>();
	const place = (r: BackupRow) => {
		if (placed.has(r.id)) return;
		if (visiting.has(r.id)) invalid('cycle in parent references');
		visiting.add(r.id);
		const parent = r[col] === null ? undefined : byId.get(r[col]);
		if (parent) place(parent);
		visiting.delete(r.id);
		placed.add(r.id);
		out.push(r);
	};
	rows.forEach(place);
	return out;
}

/**
 * Replaces every table with the staged backup, in one transaction, then puts its files in storage
 * and removes the files of the replaced data. `confirm` must be REPLACE_PHRASE unless the instance
 * is empty. Everyone (including the admin doing it) is signed out.
 */
export async function applyBackup(
	svc: Svc,
	stageDir: string,
	confirm: string | null
): Promise<BackupSummary> {
	if (!(await instanceIsEmpty(svc))) {
		if (!confirm) throw new AppError('instance_not_empty');
		if (confirm.trim() !== REPLACE_PHRASE) throw new AppError('confirmation_mismatch');
	}
	const staged = await loadStaged(svc, stageDir);
	const { tables } = staged;

	const oldKeys = fileKeys(
		await svc.db.selectFrom('attachments').select(['storage_key', 'thumb_key']).execute()
	);
	const newKeys = fileKeys(tables.attachments).filter(
		(k) => !staged.summary.manifest.missing_files.includes(k)
	);
	// files first: a failed transaction then only leaves unreferenced copies behind
	for (const key of newKeys) {
		const body = await fsp.readFile(path.join(stageDir, 'files', ...key.split('/')));
		const mime = tables.attachments.find((a) => a.storage_key === key)?.mime;
		await svc.storage.put(
			key,
			new Uint8Array(body),
			typeof mime === 'string' ? mime : 'image/jpeg'
		);
	}

	try {
		await tx(svc, async (s) => {
			const db = anyDb(s.db);
			for (const name of [...CLEARED_TABLES, ...[...BACKUP_TABLES].reverse()])
				await db.deleteFrom(name).execute();
			for (const name of BACKUP_TABLES) {
				const col = SELF_REF[name];
				const rows = col ? parentsFirst(tables[name], col) : tables[name];
				if (!rows.length) continue;
				const width = Math.max(1, Object.keys(rows[0]).length);
				const chunk = Math.max(1, Math.min(500, Math.floor(30_000 / width)));
				for (let i = 0; i < rows.length; i += chunk)
					await db
						.insertInto(name)
						.values(rows.slice(i, i + chunk))
						.execute();
			}
			await reindexAll(s);
		});
	} catch (e) {
		if (e instanceof AppError) throw e;
		// constraint violations: the backup's rows do not fit together
		invalid(e instanceof Error ? e.message : String(e));
	}

	const keep = new Set(newKeys);
	for (const key of oldKeys) {
		if (keep.has(key)) continue;
		try {
			await svc.storage.delete(key);
		} catch {
			// leftover file; harmless
		}
	}
	await fsp.rm(stageDir, { recursive: true, force: true });
	return staged.summary;
}

/** Stream helper for routes and tests. */
export function fromBuffer(buf: Uint8Array): Readable {
	return Readable.from([Buffer.from(buf)]);
}
