/**
 * Process-wide application context: config, database, search, storage, auth and the service
 * context. Created once at server start (hooks.server.ts `init`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { BetterAuthPlugin } from 'better-auth';
import { loadConfig, type Config } from './config.ts';
import { createDatabase, migrateToLatest, type Database } from './db/kysely.ts';
import { createSearchProvider } from './search/index.ts';
import { createStorage } from './storage/index.ts';
import { createAuth, type Auth } from './auth/auth.ts';
import type { Svc } from './services/context.ts';

export interface AppContext {
	config: Config;
	database: Database;
	svc: Svc;
	auth: Auth;
	close(): Promise<void>;
}

/** AUTH_SECRET, or a random secret generated once and kept in DATA_DIR. */
export function resolveAuthSecret(config: Config): string {
	if (config.authSecret) return config.authSecret;
	const file = path.join(config.dataDir, 'auth-secret');
	try {
		const s = fs.readFileSync(file, 'utf8').trim();
		if (s.length >= 32) return s;
	} catch {
		// first start
	}
	fs.mkdirSync(config.dataDir, { recursive: true });
	const secret = randomBytes(32).toString('base64url');
	fs.writeFileSync(file, secret, { mode: 0o600 });
	return secret;
}

export async function createAppContext(
	config: Config = loadConfig(),
	opts: { authPlugins?: BetterAuthPlugin[] } = {}
): Promise<AppContext> {
	const database = await createDatabase(config.databaseUrl);
	await migrateToLatest(database.db);
	const search = createSearchProvider(database.dialect);
	await search.init(database.db);
	const storage = createStorage(config.storage);
	const svc: Svc = {
		db: database.db,
		dialect: database.dialect,
		search,
		storage,
		now: () => new Date(),
		limits: { uploadMaxBytes: config.uploadMaxBytes }
	};
	const auth = createAuth({
		db: database.db,
		secret: resolveAuthSecret(config),
		baseURL: config.appUrl ?? `http://localhost:${process.env.PORT ?? 3000}`,
		plugins: opts.authPlugins,
		oidc: config.oidc
	});
	return {
		config,
		database,
		svc,
		auth,
		async close() {
			await database.destroy();
		}
	};
}

let current: Promise<AppContext> | undefined;

export function initApp(opts: { authPlugins?: BetterAuthPlugin[] } = {}): Promise<AppContext> {
	current ??= createAppContext(loadConfig(), opts);
	return current;
}

export function getApp(): Promise<AppContext> {
	return initApp();
}
