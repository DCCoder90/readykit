import { defineConfig, devices } from '@playwright/test';

/**
 * E2E runs against the production build (`npm run build` first) once per database.
 * Each project gets its own server with a fresh database (tests/e2e/serve.mjs).
 */
const ALL_DBS = [
	{ name: 'sqlite', port: 4173 },
	{ name: 'postgres', port: 4174 }
] as const;
// E2E_DB=sqlite|postgres limits the run (and the servers started) to one database, e.g. in the CI matrix.
const DBS = ALL_DBS.filter((d) => !process.env.E2E_DB || d.name === process.env.E2E_DB);

export default defineConfig<{ dbKind: 'sqlite' | 'postgres' }>({
	testDir: 'tests/e2e',
	testMatch: '**/*.e2e.ts',
	fullyParallel: false,
	workers: 2,
	retries: 0,
	reporter: [['list'], ['html', { open: 'never' }]],
	timeout: 60_000,
	use: {
		...devices['Pixel 7'],
		trace: 'retain-on-failure'
	},
	webServer: DBS.map((d) => ({
		command: `node tests/e2e/serve.mjs ${d.name} ${d.port}`,
		url: `http://127.0.0.1:${d.port}/healthz`,
		reuseExistingServer: false,
		timeout: 120_000,
		stdout: 'pipe' as const
	})),
	projects: DBS.flatMap((d) => [
		{
			name: `setup-${d.name}`,
			testMatch: '**/*.e2e-setup.ts',
			use: { baseURL: `http://localhost:${d.port}`, dbKind: d.name }
		},
		{
			name: d.name,
			dependencies: [`setup-${d.name}`],
			use: { baseURL: `http://localhost:${d.port}`, dbKind: d.name }
		}
	])
});
