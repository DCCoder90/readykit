/**
 * /api/v1 plumbing: Bearer-token authentication and JSON error mapping. Session cookies are NOT
 * accepted here, so the API needs no CSRF protection and a token's scope always applies (D-72).
 */
import { json, type RequestEvent } from '@sveltejs/kit';
import { AppError } from './errors.ts';
import type { Access } from './services/context.ts';
import { authenticateToken } from './services/tokens.ts';

export async function apiAccess(event: Pick<RequestEvent, 'request' | 'locals'>): Promise<Access> {
	const header = event.request.headers.get('authorization') ?? '';
	const m = /^Bearer\s+(\S+)$/i.exec(header);
	if (!m) throw new AppError('unauthorized', 'missing bearer token');
	return authenticateToken(event.locals.app.svc, m[1], 'api');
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

/** Wraps an endpoint: authenticates, runs, returns JSON (`status` for success, default 200). */
export function api<E extends RequestEvent>(fn: Handler<E>, status = 200) {
	return async (event: E): Promise<Response> => {
		try {
			const access = await apiAccess(event);
			return json(await fn(event, access), {
				status,
				headers: { 'cache-control': 'no-store' }
			});
		} catch (e) {
			return apiError(e);
		}
	};
}
