import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke test against an already running readykit (e.g. the Docker image):
 *   docker run -d -p 3000:3000 -v readykit-smoke:/data readykit
 *   SMOKE_URL=http://localhost:3000 npx playwright test -c playwright.smoke.config.ts
 * It needs a fresh instance: the first account it creates must become the admin.
 */
export default defineConfig({
	testDir: 'tests/smoke',
	testMatch: '**/*.smoke.ts',
	workers: 1,
	retries: 0,
	reporter: [['list']],
	timeout: 180_000,
	use: {
		...devices['Pixel 7'],
		baseURL: process.env.SMOKE_URL ?? 'http://localhost:3000',
		trace: 'retain-on-failure'
	}
});
