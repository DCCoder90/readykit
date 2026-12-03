/**
 * Process-wide application context: config, database, and (as phases land) search,
 * storage, auth and scheduler. Created once at server start (hooks.server.ts `init`).
 */
import { loadConfig, type Config } from './config';
import { createDatabase, migrateToLatest, type Database } from './db/kysely';

export interface AppContext {
	config: Config;
	database: Database;
	close(): Promise<void>;
}

export async function createAppContext(config: Config = loadConfig()): Promise<AppContext> {
	const database = await createDatabase(config.databaseUrl);
	await migrateToLatest(database.db);
	return {
		config,
		database,
		async close() {
			await database.destroy();
		}
	};
}

let current: Promise<AppContext> | undefined;

export function getApp(): Promise<AppContext> {
	current ??= createAppContext();
	return current;
}
