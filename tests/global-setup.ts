/**
 * Starts the throwaway Postgres + S3 containers once per test run.
 * Set KEEP_TEST_SERVICES=1 to leave them running between runs (faster local iteration).
 * Set TEST_SERVICES=external to skip docker entirely (services provided by CI).
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import pg from 'pg';
import { TEST_PG_ADMIN_URL, TEST_S3 } from './services';

const compose = ['compose', '-f', path.resolve('tests/docker-compose.yml')];

async function waitFor(what: string, fn: () => Promise<boolean>, timeoutMs = 90_000) {
	const end = Date.now() + timeoutMs;
	let lastErr: unknown;
	while (Date.now() < end) {
		try {
			if (await fn()) return;
		} catch (e) {
			lastErr = e;
		}
		await new Promise((r) => setTimeout(r, 500));
	}
	throw new Error(`${what} did not become ready: ${String(lastErr)}`);
}

export async function setup() {
	if (process.env.TEST_SERVICES !== 'external') {
		execFileSync('docker', [...compose, 'up', '-d', '--wait'], {
			stdio: 'inherit',
			env: { ...process.env, MSYS_NO_PATHCONV: '1' }
		});
	}
	await waitFor('postgres', async () => {
		const c = new pg.Client({ connectionString: TEST_PG_ADMIN_URL });
		await c.connect();
		await c.query('select 1');
		await c.end();
		return true;
	});
	await waitFor('s3', async () => {
		const r = await fetch(TEST_S3.endpoint + '/');
		return r.status > 0;
	});
}

export function teardown() {
	if (process.env.TEST_SERVICES === 'external' || process.env.KEEP_TEST_SERVICES === '1') return;
	execFileSync('docker', [...compose, 'down', '-v'], { stdio: 'inherit' });
}
