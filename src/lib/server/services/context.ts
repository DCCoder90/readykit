/**
 * The service layer's dependencies, passed explicitly so every service is testable against a real
 * SQLite or Postgres database without SvelteKit.
 */
import type { Kysely } from 'kysely';
import type { DB, Role, TokenScope, UnitSystem } from '../db/schema.ts';
import type { DialectName } from '../db/kysely.ts';
import type { SearchProvider } from '../search/index.ts';
import type { Storage } from '../storage/index.ts';
import { AppError, forbidden } from '../errors.ts';

export interface Svc {
	db: Kysely<DB>;
	dialect: DialectName;
	search: SearchProvider;
	storage: Storage;
	/** Injectable clock (tests pin it). */
	now: () => Date;
	limits: { uploadMaxBytes: number };
}

/** Run `fn` in a transaction (or join the current one). */
export async function tx<T>(svc: Svc, fn: (s: Svc) => Promise<T>): Promise<T> {
	if (svc.db.isTransaction) return fn(svc);
	return svc.db.transaction().execute((trx) => fn({ ...svc, db: trx }));
}

export const nowIso = (svc: Svc): string => svc.now().toISOString();

/**
 * Who is acting, in which collection, with what rights. Every collection-scoped service function
 * takes an Access and filters by `access.collectionId`, so ids from another collection are simply
 * "not found".
 */
export interface Access {
	userId: string;
	collectionId: string;
	role: Role;
	timezone: string;
	/** The viewer's display unit system. */
	unitSystem: UnitSystem;
	/** API tokens narrow what a member may do. Session access has no scope limit. */
	tokenScope?: TokenScope;
}

/** Loads the caller's membership. Non-members get `not_found` (existence is not leaked). */
export async function loadAccess(
	svc: Svc,
	userId: string,
	collectionId: string,
	tokenScope?: TokenScope
): Promise<Access> {
	const row = await svc.db
		.selectFrom('memberships as m')
		.innerJoin('collections as c', 'c.id', 'm.collection_id')
		.innerJoin('users as u', 'u.id', 'm.user_id')
		.select(['m.role', 'c.timezone', 'u.unit_system'])
		.where('m.user_id', '=', userId)
		.where('m.collection_id', '=', collectionId)
		.where('c.deleted_at', 'is', null)
		.executeTakeFirst();
	if (!row) throw new AppError('not_found', 'collection not found');
	return {
		userId,
		collectionId,
		role: row.role,
		timezone: row.timezone,
		unitSystem: row.unit_system,
		tokenScope
	};
}

export function canWrite(a: Access): boolean {
	if (a.tokenScope && a.tokenScope !== 'write') return false;
	return a.role === 'owner' || a.role === 'editor';
}
export function assertWrite(a: Access): void {
	if (!canWrite(a)) throw forbidden('write access required');
}
export function assertOwner(a: Access): void {
	if (a.tokenScope) throw forbidden('not available to API tokens');
	if (a.role !== 'owner') throw forbidden('owner role required');
}
/** The calendar feed: only with a calendar token. */
export function assertCalendar(a: Access): void {
	if (a.tokenScope !== 'ical') throw forbidden('calendar token required');
}
export function assertRead(a: Access): void {
	if (a.tokenScope === 'ical') throw forbidden('token only grants the calendar feed');
}
