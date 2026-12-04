import { redirect } from '@sveltejs/kit';
import { landingHref } from '#lib/nav.ts';
import { listCollectionsForUser } from '#lib/server/services/collections.ts';
import { COLLECTION_COOKIE } from '#lib/server/shell.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies }) => {
	if (!locals.user) redirect(303, '/login');
	const collections = await listCollectionsForUser(locals.app.svc, locals.user.id);
	if (!collections.length) redirect(303, '/collections/new');
	const last = cookies.get(COLLECTION_COOKIE);
	const c = collections.find((x) => x.id === last) ?? collections[0];
	// the user's landing page (default: the dashboard)
	const landing = landingHref(locals.user.prefs.landing, {
		collectionId: c.id,
		role: c.role,
		isAdmin: locals.user.is_instance_admin
	});
	redirect(303, landing ?? `/c/${c.id}`);
};
