/**
 * Personal tokens: API tokens with `read` or `write` scope for /api/v1, and the `ical` token behind
 * the calendar feed URL (PLAN › Reminders & integrations). An API token is either bound to one
 * collection or account-wide (`collection_id` null): usable in every collection its owner belongs
 * to, capped by the owner's role there (D-107). Calendar tokens are always bound to one collection.
 * Only a SHA-256 hash is stored; the plain token is shown once, when it is created (D-71).
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { TokenScope } from '../db/schema.ts';
import { AppError, forbidden } from '../errors.ts';
import { newId, newToken } from '../ids.ts';
import { canWrite, loadAccess, nowIso, type Access, type Svc } from './context.ts';
import { parse, reqText } from './validate.ts';

export const hashToken = (token: string): string =>
	createHash('sha256').update(token, 'utf8').digest('hex');

export interface TokenView {
	id: string;
	name: string;
	scope: TokenScope;
	created_at: string;
	last_used_at: string | null;
}

/** The collection_id form value that asks for an account-wide key. */
export const ALL_COLLECTIONS = 'all';

/** Who a presented API token acts for. `collectionId` null = an account-wide key. */
export interface TokenPrincipal {
	tokenId: string;
	userId: string;
	scope: 'read' | 'write';
	collectionId: string | null;
}

const tokenInput = z.object({
	name: reqText(100),
	scope: z.enum(['read', 'write'])
});

/** Tokens are managed with a signed-in session only, never with another token. */
function assertSession(access: Access): void {
	if (access.tokenScope) throw forbidden('tokens are managed from a signed-in session');
}

async function insertToken(
	svc: Svc,
	owner: { userId: string; collectionId: string | null },
	name: string,
	scope: TokenScope
): Promise<{ token: string; view: TokenView }> {
	const token = newToken();
	const row = {
		id: newId(),
		user_id: owner.userId,
		collection_id: owner.collectionId,
		name,
		token_hash: hashToken(token),
		scope,
		last_used_at: null,
		created_at: nowIso(svc),
		revoked_at: null
	};
	await svc.db.insertInto('api_tokens').values(row).execute();
	return {
		token,
		view: { id: row.id, name, scope, created_at: row.created_at, last_used_at: null }
	};
}

/** A new API token. Write tokens only for members who can write (a viewer's token stays read-only). */
export async function createToken(svc: Svc, access: Access, raw: unknown) {
	assertSession(access);
	const data = parse(tokenInput, raw);
	if (data.scope === 'write' && !canWrite(access))
		throw forbidden('viewers can only create read tokens');
	return insertToken(svc, access, data.name, data.scope);
}

/**
 * A new account-wide API token (D-107). Managed from a signed-in session only: callers pass the
 * session user's id. A write key still writes only where its owner may write.
 */
export async function createAccountToken(svc: Svc, userId: string, raw: unknown) {
	const data = parse(tokenInput, raw);
	return insertToken(svc, { userId, collectionId: null }, data.name, data.scope);
}

/** The person's live account-wide API tokens. */
export async function listAccountTokens(svc: Svc, userId: string): Promise<TokenView[]> {
	return svc.db
		.selectFrom('api_tokens')
		.select(['id', 'name', 'scope', 'created_at', 'last_used_at'])
		.where('user_id', '=', userId)
		.where('collection_id', 'is', null)
		.where('revoked_at', 'is', null)
		.orderBy('created_at')
		.execute();
}

export async function revokeAccountToken(svc: Svc, userId: string, id: string): Promise<void> {
	const r = await svc.db
		.updateTable('api_tokens')
		.set({ revoked_at: nowIso(svc) })
		.where('id', '=', id)
		.where('user_id', '=', userId)
		.where('collection_id', 'is', null)
		.where('revoked_at', 'is', null)
		.executeTakeFirst();
	if (Number(r.numUpdatedRows) === 0) throw new AppError('not_found', 'token not found');
}

/** The person's live API tokens in this collection (not the calendar token). */
export async function listTokens(svc: Svc, access: Access): Promise<TokenView[]> {
	assertSession(access);
	return svc.db
		.selectFrom('api_tokens')
		.select(['id', 'name', 'scope', 'created_at', 'last_used_at'])
		.where('user_id', '=', access.userId)
		.where('collection_id', '=', access.collectionId)
		.where('revoked_at', 'is', null)
		.where('scope', '!=', 'ical')
		.orderBy('created_at')
		.execute();
}

export async function revokeToken(svc: Svc, access: Access, id: string): Promise<void> {
	assertSession(access);
	const r = await svc.db
		.updateTable('api_tokens')
		.set({ revoked_at: nowIso(svc) })
		.where('id', '=', id)
		.where('user_id', '=', access.userId)
		.where('collection_id', '=', access.collectionId)
		.where('revoked_at', 'is', null)
		.executeTakeFirst();
	if (Number(r.numUpdatedRows) === 0) throw new AppError('not_found', 'token not found');
}

/** The live calendar token's creation date, or null when there is none. */
export async function calendarTokenInfo(
	svc: Svc,
	access: Access
): Promise<{ created_at: string; last_used_at: string | null } | null> {
	assertSession(access);
	return (
		(await svc.db
			.selectFrom('api_tokens')
			.select(['created_at', 'last_used_at'])
			.where('user_id', '=', access.userId)
			.where('collection_id', '=', access.collectionId)
			.where('scope', '=', 'ical')
			.where('revoked_at', 'is', null)
			.executeTakeFirst()) ?? null
	);
}

/** A new calendar feed token; any previous calendar link of this person stops working. */
export async function resetCalendarToken(svc: Svc, access: Access): Promise<string> {
	assertSession(access);
	await svc.db
		.updateTable('api_tokens')
		.set({ revoked_at: nowIso(svc) })
		.where('user_id', '=', access.userId)
		.where('collection_id', '=', access.collectionId)
		.where('scope', '=', 'ical')
		.where('revoked_at', 'is', null)
		.execute();
	return (await insertToken(svc, access, 'calendar', 'ical')).token;
}

/** Turns off the calendar link. */
export async function revokeCalendarToken(svc: Svc, access: Access): Promise<void> {
	assertSession(access);
	await svc.db
		.updateTable('api_tokens')
		.set({ revoked_at: nowIso(svc) })
		.where('user_id', '=', access.userId)
		.where('collection_id', '=', access.collectionId)
		.where('scope', '=', 'ical')
		.where('revoked_at', 'is', null)
		.execute();
}

const TOKEN_SHAPE = /^rk_[A-Za-z0-9_-]{43}$/;

/** The live token row for a presented token, or `unauthorized`; records its use (once a minute). */
async function tokenRow(svc: Svc, token: string) {
	if (!TOKEN_SHAPE.test(token)) throw new AppError('unauthorized', 'invalid token');
	const row = await svc.db
		.selectFrom('api_tokens')
		.select(['id', 'user_id', 'collection_id', 'scope', 'last_used_at'])
		.where('token_hash', '=', hashToken(token))
		.where('revoked_at', 'is', null)
		.executeTakeFirst();
	if (!row) throw new AppError('unauthorized', 'invalid token');
	return row;
}

async function touch(svc: Svc, row: { id: string; last_used_at: string | null }): Promise<void> {
	const now = svc.now();
	if (!row.last_used_at || now.getTime() - Date.parse(row.last_used_at) > 60_000)
		await svc.db
			.updateTable('api_tokens')
			.set({ last_used_at: now.toISOString() })
			.where('id', '=', row.id)
			.execute();
}

/** Who a presented API token acts for, or `unauthorized` (calendar tokens are not API tokens). */
export async function authenticateApiToken(svc: Svc, token: string): Promise<TokenPrincipal> {
	const row = await tokenRow(svc, token);
	if (row.scope !== 'read' && row.scope !== 'write')
		throw new AppError('unauthorized', 'invalid token');
	await touch(svc, row);
	return {
		tokenId: row.id,
		userId: row.user_id,
		scope: row.scope,
		collectionId: row.collection_id
	};
}

/**
 * Access for an API principal in collection `cid` (from the URL) or, for a collection-bound key
 * without one, in its own collection. The key's scope narrows the member's role (D-71):
 *  - collection-bound: another `cid` is `not_found`; a removed member's key stops working
 *    (`unauthorized`, as before D-107);
 *  - account-wide: `cid` is required; a collection the owner does not belong to is `not_found`.
 */
export async function accessFor(svc: Svc, p: TokenPrincipal, cid?: string): Promise<Access> {
	if (p.collectionId) {
		if (cid !== undefined && cid !== p.collectionId)
			throw new AppError('not_found', 'collection not found');
		try {
			return await loadAccess(svc, p.userId, p.collectionId, p.scope);
		} catch {
			throw new AppError('unauthorized', 'invalid token');
		}
	}
	if (cid === undefined)
		throw new AppError(
			'validation',
			'this key works in all your collections: use /api/v1/collections/{cid}/…'
		);
	return loadAccess(svc, p.userId, cid, p.scope);
}

/**
 * Access for a presented token, or `unauthorized`. API tokens: the token's own collection (an
 * account-wide key needs `accessFor` with a collection). Calendar tokens: their collection; a
 * removed member's or a deleted collection's tokens stop working.
 */
export async function authenticateToken(
	svc: Svc,
	token: string,
	expect: 'api' | 'ical'
): Promise<Access> {
	if (expect === 'api') return accessFor(svc, await authenticateApiToken(svc, token));
	const row = await tokenRow(svc, token);
	if (row.scope !== 'ical' || !row.collection_id)
		throw new AppError('unauthorized', 'invalid token');
	let access: Access;
	try {
		access = await loadAccess(svc, row.user_id, row.collection_id, row.scope);
	} catch {
		throw new AppError('unauthorized', 'invalid token');
	}
	await touch(svc, row);
	return access;
}
