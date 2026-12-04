import { api, jsonBody } from '#lib/server/api.ts';
import { recordInspection } from '#lib/server/services/inspections.ts';
import type { RequestEvent, RequestHandler } from './$types';

/** Record an inspection of a point; the response has the point's new next_due. */
export const POST: RequestHandler = api<RequestEvent>(
	async (event, access) =>
		recordInspection(event.locals.app.svc, access, event.params.pid, await jsonBody(event.request)),
	201
);
