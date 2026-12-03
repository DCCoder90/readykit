/** The same behaviour suite for both storage backends: local disk and S3 (RustFS container). */
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import type { Storage } from '#lib/server/storage/index.ts';
import { createLocalTestStorage, createS3TestStorage } from '../helpers/svc.ts';
import fs from 'node:fs';

const backends: [string, () => Promise<{ storage: Storage; cleanup: () => void }>][] = [
	[
		'local',
		() => {
			const { storage, dir } = createLocalTestStorage();
			return Promise.resolve({
				storage,
				cleanup: () => fs.rmSync(dir, { recursive: true, force: true })
			});
		}
	],
	['s3', async () => ({ storage: await createS3TestStorage(), cleanup: () => undefined })]
];

describe.each(backends)('storage backend: %s', (name, make) => {
	let storage: Storage;
	let cleanup: () => void;
	beforeAll(async () => {
		({ storage, cleanup } = await make());
	});
	afterAll(() => cleanup());

	it('reports its driver and health', async () => {
		expect(storage.driver).toBe(name);
		expect((await storage.check()).ok).toBe(true);
	});

	it('stores and reads bytes exactly', async () => {
		const data = new Uint8Array(70_000).map((_, i) => (i * 31) % 256);
		await storage.put('c1/a1/photo.jpg', data, 'image/jpeg');
		expect(await storage.exists('c1/a1/photo.jpg')).toBe(true);
		expect(
			Buffer.from((await storage.get('c1/a1/photo.jpg')) as Uint8Array).equals(Buffer.from(data))
		).toBe(true);
	});

	it('overwrites an existing key', async () => {
		await storage.put('c1/a2/x.txt', new TextEncoder().encode('one'), 'text/plain');
		await storage.put('c1/a2/x.txt', new TextEncoder().encode('two'), 'text/plain');
		expect(new TextDecoder().decode((await storage.get('c1/a2/x.txt')) as Uint8Array)).toBe('two');
	});

	it('returns null / false for missing keys and deletes idempotently', async () => {
		expect(await storage.get('c1/missing/none.bin')).toBeNull();
		expect(await storage.exists('c1/missing/none.bin')).toBe(false);
		await storage.put('c1/a3/del.bin', new Uint8Array([1, 2, 3]), 'application/octet-stream');
		await storage.delete('c1/a3/del.bin');
		await storage.delete('c1/a3/del.bin');
		expect(await storage.exists('c1/a3/del.bin')).toBe(false);
	});

	it('rejects keys that could escape the store', async () => {
		for (const bad of ['../etc/passwd', 'a/../../b', '/abs', 'a//b', '', 'a/./b']) {
			await expect(storage.put(bad, new Uint8Array([1]), 'x/y')).rejects.toThrow(
				/invalid storage key/
			);
		}
	});
});
