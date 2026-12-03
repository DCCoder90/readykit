import { fail } from '@sveltejs/kit';
import { field, requireUser } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => ({ me: requireUser(event) });

export const actions: Actions = {
	default: async (event) => {
		const user = requireUser(event);
		const fd = await event.request.formData();
		const unit = fd.get('unit_system');
		const name = field(fd, 'name').trim();
		if ((unit !== 'metric' && unit !== 'imperial') || !name || name.length > 100)
			return fail(400, { error: 'validation' });
		await event.locals.app.svc.db
			.updateTable('users')
			.set({ unit_system: unit, name, updated_at: new Date().toISOString() })
			.where('id', '=', user.id)
			.execute();
		return { saved: true };
	}
};
