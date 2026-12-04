/**
 * Real databases for integration tests — never mocked.
 * TEST_DB=sqlite  -> a fresh SQLite file in the OS temp dir per call
 * TEST_DB=postgres -> a fresh database on the throwaway test Postgres per call
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { createDatabase, migrateToLatest, type Database } from '#lib/server/db/kysely.ts';
import { TEST_PG_ADMIN_URL, testDbKind } from '../services';

export interface TestDatabase extends Database {
	url: string;
}

let counter = 0;

export async function createTestDatabase(
	opts: { migrate?: boolean; kind?: 'sqlite' | 'postgres' } = {}
): Promise<TestDatabase> {
	const kind = opts.kind ?? testDbKind();
	const name = `rk_${process.pid}_${Date.now().toString(36)}_${counter++}`;
	let url: string;
	let cleanup: () => Promise<void>;
	if (kind === 'sqlite') {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'readykit-test-'));
		url = `file:${path.join(dir, `${name}.db`)}`;
		cleanup = () => {
			fs.rmSync(dir, { recursive: true, force: true });
			return Promise.resolve();
		};
	} else {
		const admin = new pg.Client({ connectionString: TEST_PG_ADMIN_URL });
		await admin.connect();
		await admin.query(`CREATE DATABASE ${name}`);
		await admin.end();
		const u = new URL(TEST_PG_ADMIN_URL);
		u.pathname = '/' + name;
		url = u.toString();
		cleanup = async () => {
			const a = new pg.Client({ connectionString: TEST_PG_ADMIN_URL });
			await a.connect();
			await a.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
			await a.end();
		};
	}
	const database = await createDatabase(url);
	if (opts.migrate !== false) await migrateToLatest(database.db);
	return {
		...database,
		url,
		async destroy() {
			await database.destroy();
			await cleanup();
		}
	};
}
