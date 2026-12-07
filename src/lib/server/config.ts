/**
 * Runtime configuration. Every setting is an environment variable with a
 * sensible default so that `docker run -v data:/data readykit` works with
 * SQLite and local file storage out of the box. Every variable here is
 * documented in docs/self-hosting/configuration.md.
 */
import { z } from 'zod';
import path from 'node:path';

const bool = z
	.string()
	.optional()
	.transform((v) =>
		v === undefined ? undefined : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())
	);

const schema = z.object({
	DATA_DIR: z.string().default('./data'),
	DATABASE_URL: z.string().optional(),
	APP_URL: z.string().url().optional(),
	AUTH_SECRET: z.string().min(16).optional(),
	STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
	STORAGE_LOCAL_DIR: z.string().optional(),
	STORAGE_S3_ENDPOINT: z.string().optional(),
	STORAGE_S3_REGION: z.string().default('us-east-1'),
	STORAGE_S3_BUCKET: z.string().optional(),
	STORAGE_S3_ACCESS_KEY_ID: z.string().optional(),
	STORAGE_S3_SECRET_ACCESS_KEY: z.string().optional(),
	STORAGE_S3_FORCE_PATH_STYLE: bool,
	STORAGE_S3_PREFIX: z.string().default(''),
	UPLOAD_MAX_MB: z.coerce.number().positive().default(25),
	RESTORE_MAX_MB: z.coerce.number().positive().default(4096),
	OPEN_FOOD_FACTS_URL: z.string().url().default('https://world.openfoodfacts.org'),
	OIDC_ISSUER: z.string().optional(),
	OIDC_CLIENT_ID: z.string().optional(),
	OIDC_CLIENT_SECRET: z.string().optional(),
	OIDC_SCOPES: z.string().default('openid profile email'),
	OIDC_PROVIDER_NAME: z.string().default('SSO'),
	OIDC_REQUIRED_CLAIM: z.string().optional(),
	OIDC_REQUIRED_VALUE: z.string().optional(),
	OIDC_AUTO_REGISTER: bool,
	OIDC_DISABLE_LOCAL_LOGIN: bool,
	SCHEDULER_ENABLED: bool,
	SWEEP_TIME: z
		.string()
		.regex(/^\d{2}:\d{2}$/)
		.default('03:00'),
	LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info')
});

export type Config = {
	dataDir: string;
	databaseUrl: string;
	appUrl: string | undefined;
	authSecret: string | undefined;
	storage:
		| { driver: 'local'; dir: string }
		| {
				driver: 's3';
				endpoint: string | undefined;
				region: string;
				bucket: string;
				accessKeyId: string | undefined;
				secretAccessKey: string | undefined;
				forcePathStyle: boolean;
				prefix: string;
		  };
	uploadMaxBytes: number;
	/** largest backup file accepted for restore */
	restoreMaxBytes: number;
	/** base URL for the optional product lookup (only used when the admin turns it on) */
	openFoodFactsUrl: string;
	oidc:
		| {
				issuer: string;
				clientId: string;
				clientSecret: string;
				scopes: string[];
				providerName: string;
				requiredClaim: string | undefined;
				requiredValue: string | undefined;
				autoRegister: boolean;
				disableLocalLogin: boolean;
		  }
		| undefined;
	schedulerEnabled: boolean;
	sweepTime: string;
	logLevel: 'debug' | 'info' | 'warn' | 'error';
};

export class ConfigError extends Error {}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
	const parsed = schema.safeParse(env);
	if (!parsed.success) {
		throw new ConfigError(
			'Invalid configuration: ' +
				parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
		);
	}
	const e = parsed.data;
	const dataDir = path.resolve(e.DATA_DIR);
	const databaseUrl = e.DATABASE_URL ?? `file:${path.join(dataDir, 'readykit.db')}`;

	let storage: Config['storage'];
	if (e.STORAGE_DRIVER === 's3') {
		if (!e.STORAGE_S3_BUCKET)
			throw new ConfigError('STORAGE_S3_BUCKET is required when STORAGE_DRIVER=s3');
		storage = {
			driver: 's3',
			endpoint: e.STORAGE_S3_ENDPOINT,
			region: e.STORAGE_S3_REGION,
			bucket: e.STORAGE_S3_BUCKET,
			accessKeyId: e.STORAGE_S3_ACCESS_KEY_ID,
			secretAccessKey: e.STORAGE_S3_SECRET_ACCESS_KEY,
			forcePathStyle: e.STORAGE_S3_FORCE_PATH_STYLE ?? Boolean(e.STORAGE_S3_ENDPOINT),
			prefix: e.STORAGE_S3_PREFIX
		};
	} else {
		storage = {
			driver: 'local',
			dir: path.resolve(e.STORAGE_LOCAL_DIR ?? path.join(dataDir, 'files'))
		};
	}

	let oidc: Config['oidc'];
	if (e.OIDC_ISSUER || e.OIDC_CLIENT_ID) {
		if (!e.OIDC_ISSUER || !e.OIDC_CLIENT_ID || !e.OIDC_CLIENT_SECRET) {
			throw new ConfigError(
				'OIDC_ISSUER, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET must all be set to enable OIDC'
			);
		}
		if (!e.APP_URL) {
			// the redirect URI registered at the provider must match the one readykit sends
			throw new ConfigError('APP_URL must be set when OIDC is enabled');
		}
		if (e.OIDC_DISABLE_LOCAL_LOGIN && e.OIDC_AUTO_REGISTER === false) {
			// nobody could ever create an account (not even the first admin)
			throw new ConfigError(
				'OIDC_DISABLE_LOCAL_LOGIN=true needs OIDC_AUTO_REGISTER (it would leave no way to create accounts)'
			);
		}
		if (Boolean(e.OIDC_REQUIRED_CLAIM) !== Boolean(e.OIDC_REQUIRED_VALUE)) {
			throw new ConfigError('OIDC_REQUIRED_CLAIM and OIDC_REQUIRED_VALUE must be set together');
		}
		oidc = {
			issuer: e.OIDC_ISSUER.replace(/\/+$/, ''),
			clientId: e.OIDC_CLIENT_ID,
			clientSecret: e.OIDC_CLIENT_SECRET,
			scopes: e.OIDC_SCOPES.split(/[\s,]+/).filter(Boolean),
			providerName: e.OIDC_PROVIDER_NAME,
			requiredClaim: e.OIDC_REQUIRED_CLAIM,
			requiredValue: e.OIDC_REQUIRED_VALUE,
			autoRegister: e.OIDC_AUTO_REGISTER ?? true,
			disableLocalLogin: e.OIDC_DISABLE_LOCAL_LOGIN ?? false
		};
	}

	return {
		dataDir,
		databaseUrl,
		appUrl: e.APP_URL?.replace(/\/+$/, ''),
		authSecret: e.AUTH_SECRET,
		storage,
		uploadMaxBytes: Math.round(e.UPLOAD_MAX_MB * 1024 * 1024),
		restoreMaxBytes: Math.round(e.RESTORE_MAX_MB * 1024 * 1024),
		openFoodFactsUrl: e.OPEN_FOOD_FACTS_URL,
		oidc,
		schedulerEnabled: e.SCHEDULER_ENABLED ?? true,
		sweepTime: e.SWEEP_TIME,
		logLevel: e.LOG_LEVEL
	};
}

/**
 * Base URL for links made without a request (reminder digests): APP_URL, else localhost. Requests
 * are not used to guess it, because the Host header is client-controlled.
 */
export function backgroundAppUrl(config: Pick<Config, 'appUrl'>): string {
	return config.appUrl ?? `http://localhost:${process.env.PORT ?? 3000}`;
}
