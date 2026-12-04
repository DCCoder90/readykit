import { api } from '#lib/server/api.ts';
import { locationTree } from '#lib/server/services/locations.ts';
import type { RequestHandler } from './$types';

/** The location tree. */
export const GET: RequestHandler = api(async (event, access) => ({
	locations: await locationTree(event.locals.app.svc, access)
}));
