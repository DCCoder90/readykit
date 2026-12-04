/** Glue between SvelteKit requests and the service layer. */
import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { AppError, type ErrorCode, type Issue } from './errors.ts';
import { loadAccess, type Access } from './services/context.ts';
import type { AppContext } from './app.ts';
import type { Prefs } from '../prefs.ts';

export interface SessionUser {
	id: string;
	name: string;
	email: string;
	unit_system: 'metric' | 'imperial';
	is_instance_admin: boolean;
	/** UI preferences (users.prefs), parsed tolerantly. */
	prefs: Prefs;
}

type Ev = Pick<RequestEvent, 'locals' | 'url'>;

export function requireUser(event: Ev): SessionUser {
	if (!event.locals.user)
		redirect(303, `/login?next=${encodeURIComponent(event.url.pathname + event.url.search)}`);
	return event.locals.user;
}

export function app(event: Pick<RequestEvent, 'locals'>): AppContext {
	return event.locals.app;
}

/** Membership-checked access to the collection in the route (`params.cid`). */
export async function collectionAccess(
	event: Ev & { params: Partial<Record<string, string>> }
): Promise<Access> {
	const user = requireUser(event);
	const cid = event.params.cid;
	if (!cid) error(404, { message: 'not_found', code: 'not_found' });
	return guard(() => loadAccess(event.locals.app.svc, user.id, cid));
}

/** Run a service call from a load function: AppErrors become HTTP errors. */
export async function guard<T>(fn: () => Promise<T>): Promise<T> {
	try {
		return await fn();
	} catch (e) {
		if (e instanceof AppError) error(e.status, { message: e.code, code: e.code });
		throw e;
	}
}

export interface ActionFailure {
	error: ErrorCode;
	issues: Issue[];
	values?: Record<string, unknown>;
}

/** Run a service call from a form action: AppErrors become `fail()` with the error code. */
export async function act<T>(fn: () => Promise<T>, values?: Record<string, unknown>) {
	try {
		return { ok: true as const, value: await fn() };
	} catch (e) {
		if (e instanceof AppError) {
			return {
				ok: false as const,
				failure: fail(e.status, { error: e.code, issues: e.issues, values } satisfies ActionFailure)
			};
		}
		throw e;
	}
}

/** A text field from FormData ('' when missing or a file). */
export function field(fd: FormData, key: string): string {
	const v = fd.get(key);
	return typeof v === 'string' ? v : '';
}

/** FormData -> plain object. Repeated keys become arrays; `tags` is always an array. */
export function formObject(fd: FormData, arrays: string[] = ['tags']): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [k, v] of fd.entries()) {
		if (typeof v !== 'string') continue;
		if (arrays.includes(k)) out[k] = [...((out[k] as string[]) ?? []), v];
		else if (k in out) out[k] = [...([] as unknown[]).concat(out[k]), v];
		else out[k] = v;
	}
	for (const k of arrays) out[k] ??= [];
	return out;
}
