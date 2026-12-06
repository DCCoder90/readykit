import { describe, expect, it } from 'vitest';
import { csrfForbidden, isCsrfForbidden } from '../../src/lib/server/csrf.ts';

const url = (path: string) => new URL(`https://ready.example.com${path}`);
const req = (method: string, headers: Record<string, string> = {}) =>
	new Request('https://ready.example.com/x', { method, headers });

describe('csrf guard', () => {
	it('refuses cross-site form-like writes to the app', () => {
		for (const type of [
			undefined,
			'application/x-www-form-urlencoded',
			'multipart/form-data; boundary=x',
			'text/plain'
		])
			expect(
				isCsrfForbidden(
					req('POST', {
						origin: 'https://evil.example',
						...(type ? { 'content-type': type } : {})
					}),
					url('/c/1/items/new')
				)
			).toBe(true);
		expect(isCsrfForbidden(req('DELETE'), url('/settings'))).toBe(true);
	});

	it('allows same-origin writes, reads, JSON bodies and the token-only API', () => {
		const same = { origin: 'https://ready.example.com', 'content-type': 'multipart/form-data' };
		expect(isCsrfForbidden(req('POST', same), url('/c/1/items/new'))).toBe(false);
		expect(isCsrfForbidden(req('GET'), url('/c/1'))).toBe(false);
		expect(
			isCsrfForbidden(req('POST', { 'content-type': 'application/json' }), url('/c/1/x'))
		).toBe(false);
		expect(isCsrfForbidden(req('DELETE'), url('/api/v1/collections/c/items/i'))).toBe(false);
		expect(isCsrfForbidden(req('POST'), url('/api/v1'))).toBe(false);
		// only /api/v1 is exempt, not lookalikes
		expect(isCsrfForbidden(req('POST'), url('/api/v1x'))).toBe(true);
		expect(isCsrfForbidden(req('POST'), url('/api/auth/sign-in/email'))).toBe(true);
	});

	it('answers 403 as text, or JSON when asked', async () => {
		const plain = csrfForbidden(req('POST'));
		expect(plain.status).toBe(403);
		expect(await plain.text()).toBe('Cross-site POST form submissions are forbidden');
		const json = csrfForbidden(req('DELETE', { accept: 'application/json' }));
		expect(await json.json()).toEqual({
			message: 'Cross-site DELETE form submissions are forbidden'
		});
	});
});
