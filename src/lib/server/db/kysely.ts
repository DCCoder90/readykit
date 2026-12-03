/**
 * Dialect factory: one codebase, SQLite (default) or PostgreSQL.
 * DATABASE_URL: `file:/path/to.db` | `sqlite:/path/to.db` | `postgres://...` | `postgresql://...`
 */
import { Kysely, PostgresDialect, SqliteDialect } from 'kysely';
import { Migrator, type Migration, type MigrationProvider } from 'kysely/migration';
import fs from 'node:fs';
import path from 'node:path';
import type { DB } from './schema';
import { migrations } from './migrations/index';

export type DialectName = 'sqlite' | 'postgres';

export interface Database {
	db: Kysely<DB>;
	dialect: DialectName;
	destroy(): Promise<void>;
}

export function dialectOf(url: string): DialectName {
	if (/^postgres(ql)?:\/\//i.test(url)) return 'postgres';
	if (/^(file|sqlite):/i.test(url) || url === ':memory:') return 'sqlite';
	throw new Error(`Unsupported DATABASE_URL scheme: ${url.split(':')[0]}`);
}

export function sqlitePath(url: string): string {
	if (url === ':memory:') return url;
	const p = url.replace(/^(file|sqlite):(\/\/)?/i, '');
	return p === ':memory:' ? p : path.resolve(p);
}

export async function createDatabase(url: string): Promise<Database> {
	const dialect = dialectOf(url);
	if (dialect === 'sqlite') {
		const { default: SQLite } = await import('better-sqlite3');
		const file = sqlitePath(url);
		if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
		const sqlite = new SQLite(file);
		sqlite.pragma('journal_mode = WAL');
		sqlite.pragma('foreign_keys = ON');
		sqlite.pragma('busy_timeout = 5000');
		const db = new Kysely<DB>({ dialect: new SqliteDialect({ database: sqlite }) });
		return { db, dialect, destroy: () => db.destroy() };
	}
	const pg = await import('pg');
	const types = pg.default.types;
	// COUNT(*) and other int8 results come back as strings by default; our values fit in a JS number.
	types.setTypeParser(20, (v: string) => Number(v));
	// numeric -> number (we only use double precision, but aggregates may yield numeric)
	types.setTypeParser(1700, (v: string) => Number(v));
	const pool = new pg.default.Pool({ connectionString: url, max: 10 });
	const db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
	return { db, dialect, destroy: () => db.destroy() };
}

class StaticProvider implements MigrationProvider {
	getMigrations(): Promise<Record<string, Migration>> {
		return Promise.resolve(migrations);
	}
}

export async function migrateToLatest(db: Kysely<DB>): Promise<void> {
	const migrator = new Migrator({ db, provider: new StaticProvider() });
	const { error, results } = await migrator.migrateToLatest();
	const failed = results?.find((r) => r.status === 'Error');
	if (error || failed) {
		throw new Error(
			`Database migration failed${failed ? ` at ${failed.migrationName}` : ''}: ${String(error)}`
		);
	}
}
