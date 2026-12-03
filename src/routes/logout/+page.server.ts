import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => redirect(303, '/');

export const actions: Actions = {
	default: async ({ request, locals, cookies }) => {
		await locals.app.auth.api.signOut({ headers: request.headers }).catch(() => undefined);
		for (const c of cookies.getAll())
			if (c.name.startsWith('readykit')) cookies.delete(c.name, { path: '/' });
		redirect(303, '/login');
	}
};
