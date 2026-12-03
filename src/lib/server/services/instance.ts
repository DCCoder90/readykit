/** Instance-wide settings (admin only), stored as JSON values by key. */
import type { Kysely } from 'kysely';
import type { DB } from '../db/schema.ts';
import { forbidden } from '../errors.ts';
import type { Svc } from './context.ts';

export interface InstanceSettings {
	/** Allow anyone to create an account (the very first account is always allowed). */
	registration_open: boolean;
	/** Barcode lookups against Open Food Facts (an external service). */
	open_food_facts: boolean;
}

export const DEFAULT_SETTINGS: InstanceSettings = {
	registration_open: false,
	open_food_facts: false
};

export async function getSettings(db: Kysely<DB>): Promise<InstanceSettings> {
	const rows = await db.selectFrom('instance_settings').selectAll().execute();
	const out: InstanceSettings = { ...DEFAULT_SETTINGS };
	for (const r of rows) {
		if (r.key in out) (out as unknown as Record<string, unknown>)[r.key] = JSON.parse(r.value);
	}
	return out;
}

export async function setSettings(
	svc: Svc,
	userId: string,
	patch: Partial<InstanceSettings>
): Promise<InstanceSettings> {
	await assertInstanceAdmin(svc.db, userId);
	const now = svc.now().toISOString();
	for (const [key, value] of Object.entries(patch)) {
		if (!(key in DEFAULT_SETTINGS) || value === undefined) continue;
		await svc.db
			.insertInto('instance_settings')
			.values({ key, value: JSON.stringify(value), updated_at: now })
			.onConflict((oc) =>
				oc.column('key').doUpdateSet({ value: JSON.stringify(value), updated_at: now })
			)
			.execute();
	}
	return getSettings(svc.db);
}

export async function isInstanceAdmin(db: Kysely<DB>, userId: string): Promise<boolean> {
	const u = await db
		.selectFrom('users')
		.select('is_instance_admin')
		.where('id', '=', userId)
		.executeTakeFirst();
	return !!u?.is_instance_admin;
}

export async function assertInstanceAdmin(db: Kysely<DB>, userId: string): Promise<void> {
	if (!(await isInstanceAdmin(db, userId))) throw forbidden('instance admin only');
}

export async function userCount(db: Kysely<DB>): Promise<number> {
	const r = await db
		.selectFrom('users')
		.select((eb) => eb.fn.countAll<number>().as('n'))
		.executeTakeFirstOrThrow();
	return Number(r.n);
}
