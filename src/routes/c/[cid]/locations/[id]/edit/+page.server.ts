import { redirect } from '@sveltejs/kit';
import { getLocation, locationTree, updateLocation } from '#lib/server/services/locations.ts';
import { act, collectionAccess, formObject, guard } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	return {
		location: await guard(() => getLocation(svc, access, event.params.id)),
		tree: await locationTree(svc, access)
	};
};

export const actions: Actions = {
	default: async (event) => {
		const access = await collectionAccess(event);
		const values = formObject(await event.request.formData());
		const r = await act(
			() => updateLocation(event.locals.app.svc, access, event.params.id, values),
			values
		);
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/locations/${event.params.id}`);
	}
};
