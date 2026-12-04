import { error } from '@sveltejs/kit';
import { OIDC_PROVIDER_ID } from '#lib/server/auth/oidc.ts';
import { requireUser } from '#lib/server/web.ts';
import type { RequestHandler } from './$types';

/**
 * Connects the signed-in person's account to their OIDC identity (D-83). Accounts are never linked
 * implicitly by email, because readykit does not verify local email addresses.
 */
export const GET: RequestHandler = async (event) => {
	requireUser(event);
	const { locals, request } = event;
	if (!locals.app.config.oidc) error(404, { message: 'not_found', code: 'not_found' });
	const r = await locals.app.auth.api.linkSocialAccount({
		body: {
			provider: OIDC_PROVIDER_ID,
			callbackURL: '/settings?linked=1',
			errorCallbackURL: '/settings',
			disableRedirect: true
		},
		headers: request.headers
	});
	if (!r.url) error(503, { message: 'sso_unavailable', code: 'sso_unavailable' });
	// the provider is another origin, which SvelteKit's redirect() refuses
	return new Response(null, { status: 303, headers: { location: r.url } });
};
