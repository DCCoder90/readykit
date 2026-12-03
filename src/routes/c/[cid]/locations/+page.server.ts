import { locationTree } from '#lib/server/services/locations.ts';
import { collectionAccess, guard } from '#lib/server/web.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	return { tree: await guard(() => locationTree(event.locals.app.svc, access)) };
};
