import { error } from '@sveltejs/kit';
import { OIDC_PROVIDER_ID } from '#lib/server/auth/oidc.ts';
import type { RequestHandler } from './$types';

const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/');

/** Starts the OIDC sign-in: Better Auth stores state + PKCE verifier and gives the provider URL. */
export const GET: RequestHandler = async ({ locals, request, url }) => {
	if (!locals.app.config.oidc) error(404, { message: 'not_found', code: 'not_found' });
	const r = await locals.app.auth.api.signInSocial({
		body: {
			provider: OIDC_PROVIDER_ID,
			callbackURL: safeNext(url.searchParams.get('next')),
			errorCallbackURL: '/login',
			disableRedirect: true
		},
		headers: request.headers
	});
	if (!r.url) error(503, { message: 'sso_unavailable', code: 'sso_unavailable' });
	// the provider is another origin, which SvelteKit's redirect() refuses
	return new Response(null, { status: 303, headers: { location: r.url } });
};
