import { APIError } from 'better-auth';
import { field } from '#lib/server/web.ts';
import { fail, redirect } from '@sveltejs/kit';
import { getSettings, userCount } from '#lib/server/services/instance.ts';
import { CLAIM_REJECTED } from '#lib/server/auth/oidc.ts';
import type { Actions, PageServerLoad } from './$types';

/** Better Auth's callback error codes, grouped for the person signing in. */
function ssoErrorKind(code: string): 'denied' | 'no_account' | 'not_linked' | 'failed' {
	if (code === CLAIM_REJECTED) return 'denied';
	if (code === 'signup_disabled' || code.toLowerCase() === 'registration_closed')
		return 'no_account';
	if (code === 'account_not_linked' || code === 'unable_to_link_account') return 'not_linked';
	return 'failed';
}

const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/');

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user) redirect(303, safeNext(url.searchParams.get('next')));
	const db = locals.app.svc.db;
	const oidc = locals.app.config.oidc;
	const users = await userCount(db);
	// with SSO set up, the first account may come from the provider (and becomes admin)
	if (users === 0 && !oidc) redirect(303, '/register');
	const err = url.searchParams.get('error');
	return {
		// the first account can always be created (it becomes the admin)
		registrationOpen:
			!oidc?.disableLocalLogin && (users === 0 || (await getSettings(db)).registration_open),
		ssoError: err === null ? null : ssoErrorKind(err),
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
