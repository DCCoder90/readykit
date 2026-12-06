import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { sequence } from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { getRequestEvent } from '$app/server';
import { svelteKitHandler, sveltekitCookies } from 'better-auth/svelte-kit';
import { getTextDirection } from '#lib/paraglide/runtime.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { initApp } from '#lib/server/app.ts';
import { backgroundAppUrl } from '#lib/server/config.ts';
import { applyLogLevel } from '#lib/server/log.ts';
import { startScheduler } from '#lib/server/scheduler.ts';
import { bodyLimitFor, limitBody } from '#lib/server/body-limit.ts';
import { csrfForbidden, isCsrfForbidden } from '#lib/server/csrf.ts';
import { DEFAULT_PREFS, htmlAttrs, parsePrefs } from '#lib/prefs.ts';

const appPromise = () => initApp({ authPlugins: [sveltekitCookies(getRequestEvent)] });

export const init: ServerInit = async () => {
	// prerendering (the /offline shell) must not open a database or start timers
	if (building) return;
	const app = await appPromise();
	applyLogLevel(app.config.logLevel);
	if (app.config.schedulerEnabled && !building)
		startScheduler(app.svc, {
			sweepTime: app.config.sweepTime,
			// links in reminders; APP_URL should be set in production (the admin page warns)
			appUrl: backgroundAppUrl(app.config)
		});
};

const handleApp: Handle = async ({ event, resolve }) => {
	if (building) {
		// only the static /offline shell is prerendered; it needs no app context or session
		event.locals.user = null;
		event.locals.sessionId = null;
		return resolve(event);
	}
	const app = await appPromise();
	event.locals.app = app;
	event.locals.user = null;
	event.locals.sessionId = null;
	const session = await app.auth.api
		.getSession({ headers: event.request.headers })
		.catch(() => null);
	if (session) {
		const extra = await app.svc.db
			.selectFrom('users')
			.select(['unit_system', 'is_instance_admin', 'prefs'])
			.where('id', '=', session.user.id)
			.executeTakeFirst();
		if (extra) {
			event.locals.user = {
				id: session.user.id,
				name: session.user.name,
				email: session.user.email,
				unit_system: extra.unit_system,
				is_instance_admin: !!extra.is_instance_admin,
				prefs: parsePrefs(extra.prefs)
			};
			event.locals.sessionId = session.session.id;
		}
	}
	return svelteKitHandler({ event, resolve, auth: app.auth, building });
};

// SvelteKit's origin check is off (vite.config.ts); this one spares the token-only /api/v1 (D-107)
const handleCsrf: Handle = ({ event, resolve }) =>
	!building && isCsrfForbidden(event.request, event.url)
		? csrfForbidden(event.request)
		: resolve(event);

const handleBodyLimit: Handle = async ({ event, resolve }) => {
	if (building || event.request.method === 'GET' || event.request.method === 'HEAD')
		return resolve(event);
	const { config } = await appPromise();
	const limited = limitBody(event.request, bodyLimitFor(event.url.pathname, config));
	if (limited instanceof Response) return limited;
	return resolve({ ...event, request: limited });
};

// The <html> placeholders are always replaced: the user's theme, density and accent are rendered by
// the server (no flash of the wrong theme), defaults without a user (login, prerendered /offline).
const handleParaglide: Handle = ({ event, resolve }) =>
	paraglideMiddleware(event.request, ({ request, locale }) => {
		const attrs = htmlAttrs(event.locals.user?.prefs ?? DEFAULT_PREFS);
		return resolve(
			{ ...event, request },
			{
				transformPageChunk: ({ html }) =>
					html
						.replace('%paraglide.lang%', locale)
						.replace('%paraglide.dir%', getTextDirection(locale))
						.replace('%rk.theme%', attrs.theme)
						.replace('%rk.density%', attrs.density)
						.replace('%rk.style%', attrs.style)
			}
		);
	});

export const handle: Handle = sequence(handleCsrf, handleBodyLimit, handleApp, handleParaglide);

export const handleError: HandleServerError = (input) => {
	if (input.kind === 'app') return input.error;
	if (input.kind === 'framework' || input.kind === 'validation') {
		const code =
			input.error.status === 404
				? 'not_found'
				: input.error.status === 403
					? 'forbidden'
					: 'validation';
		return { message: code, code };
	}
	console.error(input.error);
	return { message: 'internal', code: 'internal' };
};
