/**
 * Optional OpenID Connect sign-in (PLAN › Auth: "OIDC optional and fully configurable (any
 * provider)"), on Better Auth's generic OAuth plugin. See DECISIONS D-80…D-84.
 *
 * - Endpoints and signing keys come from the issuer's discovery document; ID tokens must verify
 *   against its JWKS (with nonce binding), PKCE is always on.
 * - `OIDC_REQUIRED_CLAIM`/`OIDC_REQUIRED_VALUE` gate every OIDC sign-in, not just the first one.
 * - `OIDC_AUTO_REGISTER` lets the provider create accounts even while local registration is closed.
 * - `OIDC_DISABLE_LOCAL_LOGIN` turns off password sign-in and sign-up entirely.
 */
import type { BetterAuthPlugin } from 'better-auth';
import { genericOAuth } from 'better-auth/plugins/generic-oauth';
import type { Config } from '../config.ts';

export type OidcConfig = NonNullable<Config['oidc']>;

/** Better Auth provider id; also the last segment of the redirect URI. */
export const OIDC_PROVIDER_ID = 'oidc';
/** The redirect URI to register at the provider. */
export const oidcRedirectUri = (baseURL: string) =>
	`${baseURL.replace(/\/+$/, '')}/api/auth/callback/${OIDC_PROVIDER_ID}`;
/** Error code (on `/login?error=`) when the required claim is missing. */
export const CLAIM_REJECTED = 'oidc_claim_missing';

/** Better Auth endpoints that only exist for local (password) accounts. */
export const LOCAL_AUTH_PATHS = [
	'/sign-in/email',
	'/sign-up/email',
	'/change-password',
	'/set-password',
	'/request-password-reset',
	'/reset-password',
	'/forget-password'
];

/**
 * Does the profile carry the required claim value? The claim is looked up by its exact name
 * (namespaced claims such as `https://example.com/groups` contain dots, so there are no paths).
 * A list matches when it contains the value; a string when equal, or when it is a space- or
 * comma-separated list containing it (some providers flatten groups); booleans and numbers by
 * their text.
 */
export function claimMatches(
	profile: Record<string, unknown> | undefined,
	claim: string,
	value: string
): boolean {
	const v = profile?.[claim];
	const one = (x: unknown) =>
		(typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean') &&
		String(x) === value;
	if (Array.isArray(v)) return v.some(one);
	if (typeof v === 'string') return v === value || v.split(/[\s,]+/).includes(value);
	return one(v);
}

export function oidcPlugin(oidc: OidcConfig): BetterAuthPlugin {
	return genericOAuth({
		config: [
			{
				providerId: OIDC_PROVIDER_ID,
				name: oidc.providerName,
				discoveryUrl: `${oidc.issuer}/.well-known/openid-configuration`,
				requireIdTokenVerification: true,
				clientId: oidc.clientId,
				clientSecret: oidc.clientSecret,
				scopes: oidc.scopes,
				pkce: true,
				disableSignUp: !oidc.autoRegister,
				mapProfileToUser: (p) => ({
					name:
						(typeof p.name === 'string' && p.name) ||
						(typeof p.preferred_username === 'string' && p.preferred_username) ||
						(typeof p.email === 'string' ? p.email.split('@')[0] : '')
				})
			}
		]
	});
}

/** For `user.validateUserInfo`: rejects OIDC sign-ins without the required claim. */
export function oidcValidator(oidc: OidcConfig | undefined) {
	return (data: {
		source: { method: string; oauth?: { providerId: string; profile?: Record<string, unknown> } };
	}) => {
		if (!oidc?.requiredClaim || !oidc.requiredValue) return;
		if (data.source.method !== 'oauth' || data.source.oauth?.providerId !== OIDC_PROVIDER_ID)
			return;
		if (claimMatches(data.source.oauth.profile, oidc.requiredClaim, oidc.requiredValue)) return;
		return {
			error: CLAIM_REJECTED,
			errorDescription: 'your account at the sign-in provider is not allowed to use readykit'
		};
	};
}
