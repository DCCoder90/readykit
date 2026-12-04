import { field } from '#lib/server/web.ts';
import { fail, redirect } from '@sveltejs/kit';
import { getSettings, userCount } from '#lib/server/services/instance.ts';
import type { Actions, PageServerLoad } from './$types';

async function allowed(locals: App.Locals) {
	const db = locals.app.svc.db;
	const first = (await userCount(db)) === 0;
	return { first, open: first || (await getSettings(db)).registration_open };
}

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.user) redirect(303, '/');
	if (locals.app.config.oidc?.disableLocalLogin) redirect(303, '/login');
	const a = await allowed(locals);
	return { first: a.first, open: a.open };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const fd = await request.formData();
		const name = field(fd, 'name').trim();
		const email = field(fd, 'email').trim();
		const password = field(fd, 'password');
		if (locals.app.config.oidc?.disableLocalLogin || !(await allowed(locals)).open)
			return fail(403, { error: 'registration_closed', name, email });
		if (!name || !email || password.length < 8)
			return fail(400, { error: 'validation', name, email });
		try {
			await locals.app.auth.api.signUpEmail({
				body: { name, email, password },
				headers: request.headers
			});
		} catch (e) {
			const msg = (e as Error).message ?? '';
			return fail(400, {
				error: msg.includes('registration_closed') ? 'registration_closed' : 'validation',
				name,
				email
			});
		}
		redirect(303, '/collections/new');
	}
};
