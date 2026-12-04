/** A private app server for e2e tests that kill or wipe their server, or need their own env. */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import type { DbKind } from './fixtures';

/** Starts `node server.js` on a fresh database (SQLite file or a new Postgres database). */
export async function startServer(
	db: DbKind,
	port: number,
	/** extra variables; `undefined` removes one (e.g. APP_URL, to test the zero-config start) */
	extraEnv: Record<string, string | undefined> = {}
): Promise<ChildProcess> {
	const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rk-offline-'));
	const env: Record<string, string | undefined> = {
		...process.env,
		PORT: String(port),
		HOST: '127.0.0.1',
		APP_URL: `http://localhost:${port}`,
		DATA_DIR: dataDir,
		AUTH_SECRET: randomBytes(32).toString('base64url'),
		SCHEDULER_ENABLED: 'false',
		...extraEnv
	};
	for (const [k, v] of Object.entries(env)) if (v === undefined) delete env[k];
	if (db === 'postgres') {
		// another test run's teardown may have stopped the throwaway services; make sure they are up
		if (process.env.TEST_SERVICES !== 'external')
			execFileSync(
				'docker',
				['compose', '-f', path.resolve('tests/docker-compose.yml'), 'up', '-d', '--wait'],
				{
					stdio: 'ignore',
					env: { ...process.env, MSYS_NO_PATHCONV: '1' }
				}
			);
		const name = `rk_e2e_private_${port}`;
		const c = new pg.Client({
			connectionString: 'postgres://readykit:readykit@127.0.0.1:55432/readykit'
		});
		await c.connect();
		await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
		await c.query(`CREATE DATABASE ${name}`);
		await c.end();
		env.DATABASE_URL = `postgres://readykit:readykit@127.0.0.1:55432/${name}`;
	}
	const log = fs.openSync(path.join(dataDir, 'server.log'), 'a');
	console.log(`private server ${port}: ${dataDir}`);
	const child = spawn(process.execPath, ['server.js'], { env, stdio: ['ignore', log, log] });
	for (let i = 0; i < 100; i++) {
		const ok = await fetch(`http://127.0.0.1:${port}/healthz`)
			.then((r) => r.ok)
			.catch(() => false);
		if (ok) return child;
		await new Promise((r) => setTimeout(r, 200));
	}
	child.kill();
	throw new Error('offline test server did not start');
}
