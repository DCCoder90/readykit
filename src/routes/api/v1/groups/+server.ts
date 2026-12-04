import { api } from '#lib/server/api.ts';
import { allGroupTotals } from '#lib/server/services/groups.ts';
import type { RequestHandler } from './$types';

/** Every group with its totals, target progress and days of supply. */
export const GET: RequestHandler = api(async (event, access) => ({
	groups: await allGroupTotals(event.locals.app.svc, access)
}));
