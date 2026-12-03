import { listTemplates } from '#lib/server/services/templates.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	return { templates: await listTemplates(event.locals.app.svc, access) };
};
