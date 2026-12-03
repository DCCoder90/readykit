import { error, fail } from '@sveltejs/kit';
import { getSettings, setSettings } from '#lib/server/services/instance.ts';
import { requireUser } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const user = requireUser(event);
	if (!user.is_instance_admin) error(403, { message: 'forbidden', code: 'forbidden' });
	return { settings: await getSettings(event.locals.app.svc.db) };
};

export const actions: Actions = {
	settings: async (event) => {
		const user = requireUser(event);
		if (!user.is_instance_admin) return fail(403, { error: 'forbidden' });
		const fd = await event.request.formData();
		await setSettings(event.locals.app.svc, user.id, {
			registration_open: fd.get('registration_open') === '1',
			open_food_facts: fd.get('open_food_facts') === '1'
		});
		return { saved: true };
	}
};
