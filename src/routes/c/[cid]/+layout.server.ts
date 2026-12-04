import { COLLECTION_COOKIE, shellData } from '#lib/server/shell.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async (event) => {
	const access = await collectionAccess(event);
	event.cookies.set(COLLECTION_COOKIE, access.collectionId, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		maxAge: 60 * 60 * 24 * 365
	});
	return shellData(event, access);
};
