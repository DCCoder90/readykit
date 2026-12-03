import { allGroupTotals } from '#lib/server/services/groups.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	return { groups: await allGroupTotals(event.locals.app.svc, access) };
};
