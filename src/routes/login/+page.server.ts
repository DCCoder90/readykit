import { APIError } from 'better-auth';
import { field } from '#lib/server/web.ts';
import { fail, redirect } from '@sveltejs/kit';
import { getSettings, userCount } from '#lib/server/services/instance.ts';
import type { Actions, PageServerLoad } from './$types';

const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/');

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user) redirect(303, safeNext(url.searchParams.get('next')));
	const db = locals.app.svc.db;
	const users = await userCount(db);
	if (users === 0) redirect(303, '/register');
	const oidc = locals.app.config.oidc;
	return {
		registrationOpen: (await getSettings(db)).registration_open,
		oidc: oidc ? { name: oidc.providerName, localDisabled: oidc.disableLocalLogin } : null,
		next: safeNext(url.searchParams.get('next')),
		restored: url.searchParams.get('restored') === '1'
	};
};

export const actions: Actions = {
	default: async ({ request, locals, url }) => {
		const fd = await request.formData();
		const email = field(fd, 'email').trim();
		const password = field(fd, 'password');
		if (locals.app.config.oidc?.disableLocalLogin) return fail(403, { error: 'forbidden', email });
		try {
			await locals.app.auth.api.signInEmail({
				body: { email, password },
				headers: request.headers
			});
		} catch (e) {
			// wrong credentials are APIErrors; anything else is a server problem worth a log line
			if (!(e instanceof APIError)) console.error('sign-in failed', e);
			return fail(400, { error: 'invalid_credentials', email });
		}
		redirect(303, safeNext(url.searchParams.get('next')));
	}
};
