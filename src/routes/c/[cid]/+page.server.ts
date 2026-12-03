import { dashboard } from '#lib/server/services/dashboard.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	return { dash: await dashboard(event.locals.app.svc, access) };
};
