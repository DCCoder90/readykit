/**
 * Starts a production build of readykit for Playwright against a FRESH database.
 * Usage: node tests/e2e/serve.mjs <sqlite|postgres> <port>
 * Postgres uses the throwaway test container from tests/docker-compose.yml.
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { randomBytes } from 'node:crypto';

const [kind, port] = process.argv.slice(2);
const root = path.resolve('tests/e2e/.data', kind);
fs.rmSync(root, { recursive: true, force: true });
fs.mkdirSync(root, { recursive: true });

/** @type {Record<string, string | undefined>} */
const env = {
	...process.env,
	PORT: port,
	HOST: '127.0.0.1',
	APP_URL: `http://localhost:${port}`,
	DATA_DIR: root,
	AUTH_SECRET: randomBytes(32).toString('base64url'),
	SCHEDULER_ENABLED: 'false',
	E2E: '1'
};

if (kind === 'postgres') {
	if (process.env.TEST_SERVICES !== 'external')
		execFileSync(
			'docker',
			['compose', '-f', path.resolve('tests/docker-compose.yml'), 'up', '-d', '--wait'],
			{
				stdio: 'inherit',
				env: { ...process.env, MSYS_NO_PATHCONV: '1' }
			}
		);
	const admin = 'postgres://readykit:readykit@127.0.0.1:55432/readykit';
	const name = `rk_e2e_${port}`;
	const c = new pg.Client({ connectionString: admin });
	await c.connect();
	await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
	await c.query(`CREATE DATABASE ${name}`);
	await c.end();
	env.DATABASE_URL = `postgres://readykit:readykit@127.0.0.1:55432/${name}`;
} else if (kind !== 'sqlite') {
	throw new Error(`unknown db kind ${kind}`);
}

const child = spawn(process.execPath, ['server.js'], { env, stdio: 'inherit' });
const stop = () => child.kill('SIGTERM');
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
child.on('exit', (code) => process.exit(code ?? 0));
