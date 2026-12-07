import { defineConfig, devices } from '@playwright/test';

/**
 * Documentation screenshots: `npm run docs:screenshots` (after `npm run build`). One SQLite server
 * with a fresh database; the spec seeds invented demo data and writes docs/images/*.png.
 */
const PORT = 4179;

export default defineConfig({
	testDir: 'tests/docs',
	testMatch: '**/*.e2e.ts',
	workers: 1,
	retries: 0,
	reporter: [['list']],
	use: {
		...devices['Desktop Chrome'],
		baseURL: `http://localhost:${PORT}`,
		trace: 'retain-on-failure'
	},
	webServer: {
		command: `node tests/e2e/serve.mjs sqlite ${PORT}`,
		url: `http://127.0.0.1:${PORT}/healthz`,
		reuseExistingServer: false,
		timeout: 120_000
	}
});
