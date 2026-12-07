import { redirect } from '@sveltejs/kit';
import { createCollection } from '#lib/server/services/collections.ts';
import { act, formObject, requireUser } from '#lib/server/web.ts';
import { timeZoneOptions } from '#lib/dates.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => {
	requireUser(event);
	return { timezones: timeZoneOptions() };
};

export const actions: Actions = {
	default: async (event) => {
		const user = requireUser(event);
		const values = formObject(await event.request.formData());
		const r = await act(() => createCollection(event.locals.app.svc, user.id, values), values);
		if (!r.ok) return r.failure;
		redirect(303, `/c/${r.value.id}`);
	}
};
