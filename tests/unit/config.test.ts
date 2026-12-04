import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { ConfigError, loadConfig } from '#lib/server/config.ts';

describe('loadConfig', () => {
	it('defaults to SQLite + local storage under DATA_DIR', () => {
		const c = loadConfig({ DATA_DIR: '/data' });
		expect(c.databaseUrl).toBe(`file:${path.join(path.resolve('/data'), 'readykit.db')}`);
		expect(c.storage).toEqual({ driver: 'local', dir: path.resolve('/data/files') });
		expect(c.uploadMaxBytes).toBe(25 * 1024 * 1024);
		expect(c.oidc).toBeUndefined();
		expect(c.schedulerEnabled).toBe(true);
	});

	it('parses S3 storage', () => {
		const c = loadConfig({
			STORAGE_DRIVER: 's3',
			STORAGE_S3_BUCKET: 'b',
			STORAGE_S3_ENDPOINT: 'http://s3:9000'
		});
		expect(c.storage).toMatchObject({ driver: 's3', bucket: 'b', forcePathStyle: true });
	});

	it('requires a bucket for S3', () => {
		expect(() => loadConfig({ STORAGE_DRIVER: 's3' })).toThrow(ConfigError);
	});

	it('requires the full OIDC triple', () => {
		expect(() => loadConfig({ OIDC_ISSUER: 'https://idp' })).toThrow(ConfigError);
		const full = { OIDC_ISSUER: 'https://idp/', OIDC_CLIENT_ID: 'a', OIDC_CLIENT_SECRET: 'b' };
		// the redirect URI sent to the provider is built from APP_URL, so it is required
		expect(() => loadConfig(full)).toThrow(/APP_URL must be set/);
		// passwords off and no auto-registration would leave no way to create any account
		expect(() =>
			loadConfig({
				...full,
				APP_URL: 'https://ready.example.test',
				OIDC_DISABLE_LOCAL_LOGIN: 'true',
				OIDC_AUTO_REGISTER: 'false'
			})
		).toThrow(/OIDC_DISABLE_LOCAL_LOGIN/);
		const c = loadConfig({ ...full, APP_URL: 'https://ready.example.test' });
		expect(c.oidc).toMatchObject({
			issuer: 'https://idp',
			scopes: ['openid', 'profile', 'email'],
			autoRegister: true
		});
	});

	it('rejects invalid values', () => {
		expect(() => loadConfig({ UPLOAD_MAX_MB: '-1' })).toThrow(ConfigError);
		expect(() => loadConfig({ RESTORE_MAX_MB: '0' })).toThrow(ConfigError);
		expect(() => loadConfig({ STORAGE_DRIVER: 'ftp' })).toThrow(ConfigError);
	});
});
