import { api } from '#lib/server/api.ts';
import { allKitStatuses } from '#lib/server/services/kits.ts';
import type { RequestHandler } from './$types';

/** Every kit with its status (ok, due, incomplete, expired). */
export const GET: RequestHandler = api(async (event, access) => ({
	kits: await allKitStatuses(event.locals.app.svc, access)
}));
