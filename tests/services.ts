/** Connection details for the throwaway test services in tests/docker-compose.yml. */
export const TEST_PG_ADMIN_URL =
	process.env.TEST_PG_URL ?? 'postgres://readykit:readykit@127.0.0.1:55432/readykit';
export const TEST_S3 = {
	endpoint: process.env.TEST_S3_ENDPOINT ?? 'http://127.0.0.1:59000',
	accessKeyId: 'readykit',
	secretAccessKey: 'readykit-secret',
	region: 'us-east-1'
};
export type TestDb = 'sqlite' | 'postgres';
export function testDbKind(): TestDb {
	const v = process.env.TEST_DB ?? 'sqlite';
	if (v !== 'sqlite' && v !== 'postgres')
		throw new Error(`TEST_DB must be sqlite|postgres, got ${v}`);
	return v;
}
