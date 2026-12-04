import { describe, expect, it } from 'vitest';
import { bodyLimitFor, FORM_MAX_BYTES, limitBody } from '#lib/server/body-limit.ts';

const limits = { uploadMaxBytes: 25 * 1024 * 1024, restoreMaxBytes: 4 * 1024 ** 3 };

function chunked(bytes: number): Request {
	const body = new ReadableStream<Uint8Array>({
		start(c) {
			for (let sent = 0; sent < bytes; sent += 1024)
				c.enqueue(new Uint8Array(Math.min(1024, bytes - sent)));
			c.close();
		}
	});
	return new Request('http://x/c/1/items', { method: 'POST', body, duplex: 'half' } as RequestInit);
}

describe('request body limits', () => {
	it('picks the limit by route', () => {
		expect(bodyLimitFor('/c/abc/attachments', limits)).toBeGreaterThan(limits.uploadMaxBytes);
		expect(bodyLimitFor('/admin/restore/upload', limits)).toBe(limits.restoreMaxBytes);
		expect(bodyLimitFor('/c/abc/items/new', limits)).toBe(FORM_MAX_BYTES);
		expect(bodyLimitFor('/c/abc/attachments/evil', limits)).toBe(FORM_MAX_BYTES);
	});

	it('refuses a declared length over the limit with 413', async () => {
		const r = limitBody(
			new Request('http://x/', {
				method: 'POST',
				body: 'x'.repeat(20),
				headers: { 'content-length': '20' }
			}),
			10
		);
		expect(r).toBeInstanceOf(Response);
		expect((r as Response).status).toBe(413);
		expect(await (r as Response).json()).toEqual({ error: 'file_too_large' });
	});

	it('passes bodies within the limit through unchanged', async () => {
		const r = limitBody(chunked(4096), 8192);
		expect(r).toBeInstanceOf(Request);
		expect((await (r as Request).arrayBuffer()).byteLength).toBe(4096);
		const get = new Request('http://x/');
		expect(limitBody(get, 1)).toBe(get);
	});

	it('stops a chunked body without a length once it passes the limit', async () => {
		const r = limitBody(chunked(10_000), 4096) as Request;
		await expect(r.arrayBuffer()).rejects.toThrow();
	});
});
