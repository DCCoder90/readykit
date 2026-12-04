/**
 * Authentication via Better Auth.
 * - Local email + password accounts (default). Passwords are hashed by Better Auth (scrypt).
 * - Optional OpenID Connect provider (oidc.ts).
 * Better Auth's models are mapped onto our snake_case tables and run in portable storage mode
 * (dates as ISO text, booleans as 0/1) on both engines — see DECISIONS D-08/D-09.
 */
import { APIError, betterAuth, type BetterAuthPlugin } from 'better-auth';
import type { Kysely } from 'kysely';
import type { DB } from '../db/schema.ts';
import { newId } from '../ids.ts';
import { getSettings, userCount } from '../services/instance.ts';
import { LOCAL_AUTH_PATHS, oidcPlugin, oidcValidator, type OidcConfig } from './oidc.ts';

export interface AuthOptions {
	db: Kysely<DB>;
	secret: string;
	baseURL: string;
	plugins?: BetterAuthPlugin[];
	/** Paths (Better Auth endpoint paths) allowed to create users while registration is closed. */
	alwaysAllowSignUpPaths?: string[];
	/** Optional OpenID Connect provider. */
	oidc?: OidcConfig;
	/** Disable rate limiting (tests). */
	rateLimit?: boolean;
}

const stamps = { createdAt: 'created_at', updatedAt: 'updated_at' } as const;

export function createAuth(opts: AuthOptions) {
	const secure = opts.baseURL.startsWith('https://');
	const oidc = opts.oidc;
	// with auto-registration the provider (and the required claim) decides who gets an account,
	// even while local registration is closed (D-82)
	const signUpPaths = [
		...(opts.alwaysAllowSignUpPaths ?? []),
		// the hook sees the route pattern (/callback/:id); OIDC is the only OAuth provider
		...(oidc?.autoRegister ? ['/callback/'] : [])
	];
	return betterAuth({
		appName: 'readykit',
		baseURL: opts.baseURL,
		secret: opts.secret,
		telemetry: { enabled: false },
		disabledPaths: oidc?.disableLocalLogin ? LOCAL_AUTH_PATHS : [],
		database: { db: opts.db, type: 'sqlite' },
		advanced: {
			cookiePrefix: 'readykit',
			useSecureCookies: secure,
			database: { generateId: () => newId(), validateSchema: false }
		},
		rateLimit: {
			enabled: opts.rateLimit ?? true,
			window: 60,
			max: 300,
			customRules: {
				'/sign-in/email': { window: 60, max: 30 },
				'/sign-up/email': { window: 60, max: 10 }
			}
		},
		emailAndPassword: {
			enabled: !oidc?.disableLocalLogin,
			minPasswordLength: 8,
			maxPasswordLength: 128,
			autoSignIn: true
		},
		user: {
			modelName: 'users',
			fields: { emailVerified: 'email_verified', ...stamps },
			validateUserInfo: oidcValidator(oidc)
		},
		session: {
			modelName: 'sessions',
			fields: {
				userId: 'user_id',
				expiresAt: 'expires_at',
				ipAddress: 'ip_address',
				userAgent: 'user_agent',
				...stamps
			},
			expiresIn: 60 * 60 * 24 * 30,
			updateAge: 60 * 60 * 24
		},
		account: {
			modelName: 'accounts',
			fields: {
				userId: 'user_id',
				accountId: 'account_id',
				providerId: 'provider_id',
				accessToken: 'access_token',
				refreshToken: 'refresh_token',
				idToken: 'id_token',
				accessTokenExpiresAt: 'access_token_expires_at',
				refreshTokenExpiresAt: 'refresh_token_expires_at',
				...stamps
			}
		},
		verification: {
			modelName: 'verifications',
			fields: { expiresAt: 'expires_at', ...stamps }
		},
		databaseHooks: {
			user: {
				create: {
					before: async (user, ctx) => {
						const first = (await userCount(opts.db)) === 0;
						if (!first) {
							const settings = await getSettings(opts.db);
							const path = ctx?.path ?? '';
							const allowed =
								settings.registration_open || signUpPaths.some((p) => path.startsWith(p));
							if (!allowed)
								throw new APIError('FORBIDDEN', {
									message: 'registration_closed',
									code: 'REGISTRATION_CLOSED'
								});
						}
						return { data: { ...user, email: user.email.toLowerCase() } };
					},
					after: async (user) => {
						// The first account on a new instance becomes the instance admin.
						if ((await userCount(opts.db)) === 1) {
							await opts.db
								.updateTable('users')
								.set({ is_instance_admin: 1 })
								.where('id', '=', user.id)
								.execute();
						}
					}
				}
			}
		},
		plugins: [...(oidc ? [oidcPlugin(oidc)] : []), ...(opts.plugins ?? [])]
	});
}

export type Auth = ReturnType<typeof createAuth>;
