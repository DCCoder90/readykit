import { redirect } from '@sveltejs/kit';
import { landingHref } from '#lib/nav.ts';
import { listCollectionsForUser } from '#lib/server/services/collections.ts';
import { findOwnView, viewHref } from '#lib/server/services/views.ts';
import { COLLECTION_COOKIE } from '#lib/server/shell.ts';
import { landingViewId } from '#lib/views.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies }) => {
	if (!locals.user) redirect(303, '/login');
	const collections = await listCollectionsForUser(locals.app.svc, locals.user.id);
	if (!collections.length) redirect(303, '/collections/new');
	const last = cookies.get(COLLECTION_COOKIE);
	const c = collections.find((x) => x.id === last) ?? collections[0];
	// a saved view (in the collection it was made in); the dashboard once it is gone
	const viewId = landingViewId(locals.user.prefs.landing);
	if (viewId) {
		const view = await findOwnView(locals.app.svc, locals.user.id, viewId);
		if (view && collections.some((x) => x.id === view.collection_id))
			redirect(303, viewHref(view.collection_id, view.query));
		redirect(303, `/c/${c.id}`);
	}
	// the user's landing page (default: the dashboard)
	const landing = landingHref(locals.user.prefs.landing, {
		collectionId: c.id,
		role: c.role,
		isAdmin: locals.user.is_instance_admin
	});
	redirect(303, landing ?? `/c/${c.id}`);
};
