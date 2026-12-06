/**
 * /api/v1 plumbing: Bearer-token authentication and JSON error mapping. Session cookies are NOT
 * accepted here, so the API needs no CSRF protection and a token's scope always applies (D-72).
 * Collection routes live under /api/v1/collections/{cid}/…; the older paths without `{cid}` work
 * for collection-bound keys only (D-107).
 */
import { json, type RequestEvent } from '@sveltejs/kit';
import { AppError } from './errors.ts';
import type { Access } from './services/context.ts';
import { accessFor, authenticateApiToken, type TokenPrincipal } from './services/tokens.ts';

type ApiEvent = Pick<RequestEvent, 'request' | 'locals'> & {
	params?: Partial<Record<string, string>>;
};

/** The presented key's principal, or `unauthorized`. */
export async function apiPrincipal(
	event: Pick<RequestEvent, 'request' | 'locals'>
): Promise<TokenPrincipal> {
	const header = event.request.headers.get('authorization') ?? '';
	const m = /^Bearer\s+(\S+)$/i.exec(header);
	if (!m) throw new AppError('unauthorized', 'missing bearer token');
	return authenticateApiToken(event.locals.app.svc, m[1]);
}

/** Access in the route's collection (`params.cid`), or the key's own collection on older paths. */
export async function apiAccess(event: ApiEvent): Promise<Access> {
	return accessFor(event.locals.app.svc, await apiPrincipal(event), event.params?.cid);
}

export function apiError(e: unknown): Response {
	if (e instanceof AppError) {
		const headers: Record<string, string> = {};
		if (e.code === 'unauthorized') headers['www-authenticate'] = 'Bearer realm="readykit"';
		return json(
			{ error: e.code, message: e.message, ...(e.issues.length ? { issues: e.issues } : {}) },
			{ status: e.status, headers }
		);
	}
	console.error('api error', e);
	return json({ error: 'internal', message: 'internal error' }, { status: 500 });
}

/** Reads a JSON object body ({} when empty); anything else is a validation error. */
export async function jsonBody(request: Request): Promise<Record<string, unknown>> {
	const text = await request.text();
	if (!text.trim()) return {};
	let v: unknown;
	try {
		v = JSON.parse(text);
	} catch {
		throw new AppError('validation', 'body must be JSON');
	}
	if (typeof v !== 'object' || v === null || Array.isArray(v))
		throw new AppError('validation', 'body must be a JSON object');
	return v as Record<string, unknown>;
}

type Handler<E extends RequestEvent> = (event: E, access: Access) => Promise<unknown>;

const JSON_HEADERS = { 'cache-control': 'no-store' };

/** Wraps an endpoint: authenticates, runs, returns JSON (`status` for success, default 200). */
export function api<E extends RequestEvent>(fn: Handler<E>, status = 200) {
	return async (event: E): Promise<Response> => {
		try {
			const access = await apiAccess(event);
			return json(await fn(event, access), { status, headers: JSON_HEADERS });
		} catch (e) {
			return apiError(e);
		}
	};
}

/** Like `api`, for routes about the key's owner rather than one collection (/me, /collections). */
export function apiUser<E extends RequestEvent>(
	fn: (event: E, principal: TokenPrincipal) => Promise<unknown>
) {
	return async (event: E): Promise<Response> => {
		try {
			const principal = await apiPrincipal(event);
			return json(await fn(event, principal), { headers: JSON_HEADERS });
		} catch (e) {
			return apiError(e);
		}
	};
}
