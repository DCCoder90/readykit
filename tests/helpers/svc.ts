/**
 * Service-layer test context on a REAL database (SQLite or Postgres per TEST_DB).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CreateBucketCommand } from '@aws-sdk/client-s3';
import type { Svc, Access } from '#lib/server/services/context.ts';
import { loadAccess } from '#lib/server/services/context.ts';
import { createSearchProvider } from '#lib/server/search/index.ts';
import { LocalStorage } from '#lib/server/storage/local.ts';
import { S3Storage } from '#lib/server/storage/s3.ts';
import type { Storage } from '#lib/server/storage/index.ts';
import { newId } from '#lib/server/ids.ts';
import { createCollection } from '#lib/server/services/collections.ts';
import type { Role } from '#lib/server/db/schema.ts';
import { createTestDatabase, type TestDatabase } from './db.ts';
import { TEST_S3 } from '../services.ts';

export interface TestCtx {
	svc: Svc;
	database: TestDatabase;
	/** Mutable clock: set `ctx.clock.now = new Date(...)`. */
	clock: { now: Date };
	destroy(): Promise<void>;
}

export async function createS3TestStorage(): Promise<S3Storage> {
	const bucket = `rk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
	const storage = new S3Storage({
		driver: 's3',
		endpoint: TEST_S3.endpoint,
		region: TEST_S3.region,
		bucket,
		accessKeyId: TEST_S3.accessKeyId,
		secretAccessKey: TEST_S3.secretAccessKey,
		forcePathStyle: true,
		prefix: 'test'
	});
	await storage.client.send(new CreateBucketCommand({ Bucket: bucket }));
	return storage;
}

export function createLocalTestStorage(): { storage: LocalStorage; dir: string } {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'readykit-files-'));
	return { storage: new LocalStorage(dir), dir };
}

export async function createTestCtx(
	opts: { storage?: 'local' | 's3'; uploadMaxBytes?: number; kind?: 'sqlite' | 'postgres' } = {}
): Promise<TestCtx> {
	const database = await createTestDatabase({ kind: opts.kind });
	const search = createSearchProvider(database.dialect);
	await search.init(database.db);
	let storage: Storage;
	let dir: string | undefined;
	if (opts.storage === 's3') storage = await createS3TestStorage();
	else ({ storage, dir } = createLocalTestStorage());
	const clock = { now: new Date('2026-06-15T12:00:00.000Z') };
	const svc: Svc = {
		db: database.db,
		dialect: database.dialect,
		search,
		storage,
		now: () => clock.now,
		limits: { uploadMaxBytes: opts.uploadMaxBytes ?? 5 * 1024 * 1024 }
	};
	return {
		svc,
		database,
		clock,
		async destroy() {
			await database.destroy();
			if (dir) fs.rmSync(dir, { recursive: true, force: true });
		}
	};
}

let n = 0;
/** Insert a user row directly (auth flows are tested separately through Better Auth). */
export async function createUser(
	svc: Svc,
	name = `User ${++n}`,
	unitSystem: 'metric' | 'imperial' = 'metric'
) {
	const now = svc.now().toISOString();
	const user = {
		id: newId(),
		name,
		email: `${name.toLowerCase().replace(/\W+/g, '.')}.${newId().slice(-6)}@example.test`,
		email_verified: 0,
		image: null,
		unit_system: unitSystem,
		is_instance_admin: 0,
		created_at: now,
		updated_at: now
	};
	await svc.db.insertInto('users').values(user).execute();
	return user;
}

/** A user who owns a fresh collection, with their Access. */
export async function ownerWithCollection(
	svc: Svc,
	timezone = 'America/Chicago',
	unitSystem: 'metric' | 'imperial' = 'metric'
) {
	const user = await createUser(svc, undefined, unitSystem);
	const collection = await createCollection(svc, user.id, {
		name: 'Home',
		timezone,
		default_unit_system: unitSystem
	});
	const access = await loadAccess(svc, user.id, collection.id);
	return { user, collection, access };
}

export async function memberAccess(svc: Svc, collectionId: string, role: Role): Promise<Access> {
	const user = await createUser(svc);
	const now = svc.now().toISOString();
	await svc.db
		.insertInto('memberships')
		.values({
			id: newId(),
			collection_id: collectionId,
			user_id: user.id,
			role,
			created_at: now,
			updated_at: now
		})
		.execute();
	return loadAccess(svc, user.id, collectionId);
}
