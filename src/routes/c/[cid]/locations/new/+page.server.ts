import { redirect } from '@sveltejs/kit';
import { createLocation, locationTree } from '#lib/server/services/locations.ts';
import { act, collectionAccess, formObject } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	return {
		tree: await locationTree(event.locals.app.svc, access),
		parentId: event.url.searchParams.get('parent')
	};
};

export const actions: Actions = {
	default: async (event) => {
		const access = await collectionAccess(event);
		const values = formObject(await event.request.formData());
		const r = await act(() => createLocation(event.locals.app.svc, access, values), values);
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/locations/${r.value.id}`);
	}
};
