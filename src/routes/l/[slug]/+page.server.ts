import { error, redirect } from '@sveltejs/kit';
import { findLocationBySlug } from '#lib/server/services/locations.ts';
import { requireUser } from '#lib/server/web.ts';
import type { PageServerLoad } from './$types';

/** QR label target: /l/<slug> -> the location page (members only). */
export const load: PageServerLoad = async (event) => {
	const user = requireUser(event);
	const hit = await findLocationBySlug(event.locals.app.svc, user.id, event.params.slug);
	if (!hit) error(404, { message: 'not_found', code: 'not_found' });
	redirect(303, `/c/${hit.collectionId}/locations/${hit.locationId}`);
};
