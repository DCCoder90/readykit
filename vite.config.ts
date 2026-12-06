import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

const integration = (db: 'sqlite' | 'postgres') => ({
	extends: './vite.config.ts',
	test: {
		name: `int-${db}`,
		environment: 'node',
		include: ['tests/integration/**/*.test.ts'],
		env: { TEST_DB: db },
		testTimeout: 30_000,
		hookTimeout: 60_000
	}
});

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({ out: 'build', precompress: true }),
			serviceWorker: { register: true },
			// only /offline is prerendered; it must not crawl into server-rendered pages
			prerender: { crawl: false },
			// the same origin check runs in hooks.server.ts, minus the token-only /api/v1 (D-107)
			csrf: { trustedOrigins: ['*'] }
		}),
		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			emitTsDeclarations: true,
			strategy: ['baseLocale']
		})
	],
	test: {
		expect: { requireAssertions: true },
		globalSetup: ['./tests/global-setup.ts'],
		coverage: {
			provider: 'v8',
			include: ['src/lib/server/**/*.ts'],
			reporter: ['text-summary', 'json-summary', 'html'],
			reportsDirectory: './coverage',
			thresholds: {
				'src/lib/server/services/**': { lines: 85 },
				'src/lib/server/notify/**': { lines: 85 }
			}
		},
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'unit',
					environment: 'node',
					include: ['tests/unit/**/*.test.ts']
				}
			},
			integration('sqlite'),
			integration('postgres')
		]
	}
});
