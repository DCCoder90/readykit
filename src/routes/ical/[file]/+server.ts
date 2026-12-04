import { error } from '@sveltejs/kit';
import { AppError } from '#lib/server/errors.ts';
import { calendarEvents, renderCalendar } from '#lib/server/notify/ical.ts';
import { authenticateToken } from '#lib/server/services/tokens.ts';
import type { RequestHandler } from './$types';

/** Per-person secret calendar feed: /ical/<token>.ics (no session; the URL is the secret). */
export const GET: RequestHandler = async (event) => {
	const m = /^(rk_[A-Za-z0-9_-]{43})\.ics$/.exec(event.params.file);
	if (!m) error(404, { message: 'not found', code: 'not_found' });
	const { svc, config } = event.locals.app;
	let access;
	try {
		access = await authenticateToken(svc, m[1], 'ical');
	} catch (e) {
		// a wrong or revoked link looks like any other missing page
		if (e instanceof AppError) error(404, { message: 'not found', code: 'not_found' });
		throw e;
	}
	const collection = await svc.db
		.selectFrom('collections')
		.select('name')
		.where('id', '=', access.collectionId)
		.executeTakeFirstOrThrow();
	const appUrl = config.appUrl ?? event.url.origin;
	const body = renderCalendar(
		`readykit · ${collection.name}`,
		await calendarEvents(svc, access, appUrl),
		svc.now()
	);
	return new Response(body, {
		headers: {
			'content-type': 'text/calendar; charset=utf-8',
			'cache-control': 'private, no-store',
			'x-robots-tag': 'noindex'
		}
	});
};
