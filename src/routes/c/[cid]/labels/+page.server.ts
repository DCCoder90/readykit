import { locationTree } from '#lib/server/services/locations.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	return {
		tree: (await locationTree(event.locals.app.svc, access)).map((l) => ({
			id: l.id,
			name: l.name,
			depth: l.depth
		})),
		preselect: event.url.searchParams.getAll('location')
	};
};
