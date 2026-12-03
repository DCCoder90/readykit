import { getCollection, listCollectionsForUser } from '#lib/server/services/collections.ts';
import { canWrite } from '#lib/server/services/context.ts';
import { collectionAccess, requireUser } from '#lib/server/web.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async (event) => {
	const user = requireUser(event);
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	event.cookies.set('rk_collection', access.collectionId, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		maxAge: 60 * 60 * 24 * 365
	});
	return {
		user,
		collection: await getCollection(svc, access),
		collections: await listCollectionsForUser(svc, user.id),
		role: access.role,
		canWrite: canWrite(access)
	};
};
