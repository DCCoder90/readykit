/**
 * Reminders (PLAN › Reminders & integrations): notifiers, the daily digest and the three senders,
 * against local HTTP stub servers — nothing leaves the machine.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
	createNotifier,
	deleteNotifier,
	listNotifiers,
	localNow,
	maskUrl,
	runDueDigests,
	setNotifierEnabled,
	testNotifier
} from '#lib/server/services/notifiers.ts';
import { buildDigest, digestMarkdown, type Digest } from '#lib/server/notify/digest.ts';
import { createItem } from '#lib/server/services/items.ts';
import { addBatch } from '#lib/server/services/batches.ts';
import { createPoint } from '#lib/server/services/inspections.ts';
import { createTemplate } from '#lib/server/services/templates.ts';
import { updateCollection } from '#lib/server/services/collections.ts';
import type { Access } from '#lib/server/services/context.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

interface Hit {
	method: string;
	url: string;
	headers: http.IncomingHttpHeaders;
	body: string;
}

/** A local HTTP server that records requests and answers with `status`. */
async function stub() {
	const hits: Hit[] = [];
	const state = { status: 200 };
	const server = http.createServer((req, res) => {
		const chunks: Buffer[] = [];
		req.on('data', (c: Buffer) => chunks.push(c));
		req.on('end', () => {
			hits.push({
				method: req.method ?? '',
				url: req.url ?? '',
				headers: req.headers,
				body: Buffer.concat(chunks).toString('utf8')
			});
			res.statusCode = state.status;
			res.end(state.status === 200 ? 'ok' : 'stub says no');
		});
	});
	await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
	const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	return {
		base,
		hits,
		state,
		close: () => new Promise<void>((r) => server.close(() => r()))
	};
}

const APP = 'https://ready.example.test';

describe('notifiers and the daily digest', () => {
	let ctx: TestCtx;
	let owner: Access;
	let s: Awaited<ReturnType<typeof stub>>;
	beforeAll(async () => {
		ctx = await createTestCtx();
		// America/Chicago; test clock 2026-06-15T12:00Z = 07:00 local
		({ access: owner } = await ownerWithCollection(ctx.svc));
		s = await stub();
	});
	afterAll(async () => {
		await s.close();
		await ctx.destroy();
	});
	beforeEach(() => {
		s.hits.length = 0;
		s.state.status = 200;
	});

	it('validates settings; owners only; secrets are never shown or written to history', async () => {
		for (const bad of [
			{ type: 'webhook', name: 'x', url: '' },
			{ type: 'webhook', name: 'x', url: 'not a url' },
			{ type: 'ntfy', name: 'x', url: 'ftp://example.test/topic' },
			{ type: 'email', name: 'x', url: 'https://example.test' },
			{ type: 'apprise', name: '', url: 'https://example.test' },
			{ type: 'apprise', name: 'x', url: 'https://example.test', lead_days: '0' }
		])
			await expect(createNotifier(ctx.svc, owner, bad)).rejects.toMatchObject({
				code: 'validation'
			});
		const editor = await memberAccess(ctx.svc, owner.collectionId, 'editor');
		await expect(
			createNotifier(ctx.svc, editor, { type: 'webhook', name: 'x', url: s.base })
		).rejects.toMatchObject({ code: 'forbidden' });
		await expect(listNotifiers(ctx.svc, editor)).rejects.toMatchObject({ code: 'forbidden' });

		const n = await createNotifier(ctx.svc, owner, {
			type: 'webhook',
			name: 'Home Assistant',
			url: `${s.base}/hook`,
			secret: 'shh-very-secret'
		});
		expect(n).toMatchObject({
			has_secret: true,
			url: `${s.base}/hook`,
			lead_days: 14,
			enabled: true
		});
		expect(JSON.stringify(await listNotifiers(ctx.svc, owner))).not.toContain('shh-very-secret');
		const history = await ctx.svc.db
			.selectFrom('history')
			.select(['after'])
			.where('entity_type', '=', 'notifier')
			.execute();
		expect(JSON.stringify(history)).not.toContain('shh-very-secret');
		await deleteNotifier(ctx.svc, owner, n.id);
		expect(await listNotifiers(ctx.svc, owner)).toEqual([]);
		await expect(deleteNotifier(ctx.svc, owner, n.id)).rejects.toMatchObject({ code: 'not_found' });

		// keys and credentials inside URLs are masked too
		const a = await createNotifier(ctx.svc, owner, {
			type: 'apprise',
			name: 'Apprise',
			url: 'https://bob:hunter2@apprise.example.test/notify/k3y-s3cret'
		});
		expect(a.url).toBe('https://•••@apprise.example.test/notify/•••');
		const all = JSON.stringify([
			await listNotifiers(ctx.svc, owner),
			await ctx.svc.db.selectFrom('history').select(['after']).execute()
		]);
		for (const secret of ['hunter2', 'k3y-s3cret', 'bob']) expect(all).not.toContain(secret);
		await deleteNotifier(ctx.svc, owner, a.id);
	});

	it('masks credentials, Apprise keys and ntfy topics in shown URLs', () => {
		expect(maskUrl('ntfy', 'https://ntfy.sh/my-private-topic')).toBe('https://ntfy.sh/my•••');
		expect(maskUrl('apprise', 'http://apprise:8000/notify')).toBe('http://apprise:8000/notify');
		expect(maskUrl('webhook', 'https://hooks.example.test/x?token=abc')).toBe(
			'https://hooks.example.test/x?•••'
		);
		expect(maskUrl('webhook', 'https://hooks.example.test/a/b')).toBe(
			'https://hooks.example.test/a/b'
		);
		expect(maskUrl('webhook', 'not a url')).toBe('•••');
		expect(maskUrl('webhook', '')).toBe('');
	});

	describe('with things to report', () => {
		let webhook: string;
		let ntfy: string;
		let apprise: string;
		beforeAll(async () => {
			// overdue point (never inspected, item created 30 days ago)
			ctx.clock.now = new Date('2026-05-16T12:00:00Z');
			const gen = await createItem(ctx.svc, owner, { name: 'Generator' });
			await createPoint(ctx.svc, owner, gen.id, {
				name: 'Run under load',
				interval_value: '1',
				interval_unit: 'months'
			});
			ctx.clock.now = new Date('2026-06-15T12:00:00Z');
			// expiring in 10 days, with a rotate window of 30 days
			const rice = await createItem(ctx.svc, owner, {
				name: 'Rice',
				tracking: 'batched',
				unit: 'kg',
				rotate_window_days: '30'
			});
			await addBatch(ctx.svc, owner, rice.id, { quantity: '5', printed_expiry: '2026-06-25' });
			// restock flag
			await createItem(ctx.svc, owner, {
				name: 'Batteries',
				restock_flag: '1',
				restock_reason: 'used for the radio'
			});
			// an incomplete kit
			const t = await createTemplate(ctx.svc, owner, {
				name: 'Go bag',
				lines: [{ label: 'Water', required_qty: '2', match: { nameContains: 'water' } }]
			});
			await createItem(ctx.svc, owner, { name: 'Bag', is_kit: '1', kit_template_id: t.id });

			webhook = (
				await createNotifier(ctx.svc, owner, {
					type: 'webhook',
					name: 'hook',
					url: `${s.base}/hook`,
					secret: 'k3y'
				})
			).id;
			ntfy = (
				await createNotifier(ctx.svc, owner, {
					type: 'ntfy',
					name: 'phone',
					url: `${s.base}/sub/path/ready-topic?ignored=1`,
					token: 'tk_123',
					lead_days: '5'
				})
			).id;
			apprise = (
				await createNotifier(ctx.svc, owner, {
					type: 'apprise',
					name: 'family',
					url: `${s.base}/notify/apprise`,
					tag: 'family'
				})
			).id;
		});

		it('the digest has every section, with links', async () => {
			const d = await buildDigest(ctx.svc, owner.collectionId, 14, APP);
			const titles = (k: keyof Digest['sections']) => d.sections[k].map((r) => r.title);
			expect(titles('overdue')).toEqual(['Run under load — Generator']);
			expect(d.sections.overdue[0]).toMatchObject({
				date: '2026-05-16',
				url: expect.stringMatching(new RegExp(`^${APP}/c/${owner.collectionId}/items/`)) as string
			});
			expect(titles('expiring')).toEqual(['Rice (5 kg)']);
			expect(titles('rotate_soon')).toEqual(['Rice (5 kg)']);
			expect(titles('restock')).toEqual(['Batteries — used for the radio']);
			expect(titles('kits')).toEqual(['Bag — Incomplete']);
			expect(d.total).toBe(5);
			// a shorter lead time leaves the batch out of "expiring"
			expect((await buildDigest(ctx.svc, owner.collectionId, 5, APP)).counts.expiring).toBe(0);
			const md = digestMarkdown(d);
			expect(md).toContain('**Overdue**');
			expect(md).toContain('- 2026-05-16 · Run under load — Generator');
			expect(md).toContain('**Expiring within 14 days**');
			expect(md.endsWith(`${APP}/c/${owner.collectionId}`)).toBe(true);
		});

		it('webhook: documented JSON payload, signed with HMAC-SHA256', async () => {
			expect(await testNotifier(ctx.svc, owner, webhook, APP)).toEqual({ sent: true, error: null });
			const [hit] = s.hits;
			expect(hit).toMatchObject({ method: 'POST', url: '/hook' });
			expect(hit.headers['content-type']).toBe('application/json');
			expect(hit.headers['x-readykit-event']).toBe('test');
			const expected = 'sha256=' + createHmac('sha256', 'k3y').update(hit.body).digest('hex');
			expect(hit.headers['x-readykit-signature']).toBe(expected);
			const body = JSON.parse(hit.body) as Digest;
			expect(body).toMatchObject({
				event: 'test',
				collection: { id: owner.collectionId, name: 'Home' },
				lead_days: 14,
				total: 5,
				counts: { overdue: 1, due_soon: 0, expiring: 1, rotate_soon: 1, kits: 1, restock: 1 }
			});
		});

		it('ntfy: JSON publish to the server root with topic, markdown and the access token', async () => {
			await testNotifier(ctx.svc, owner, ntfy, APP);
			const [hit] = s.hits;
			expect(hit.url).toBe('/sub/path');
			expect(hit.headers.authorization).toBe('Bearer tk_123');
			const body = JSON.parse(hit.body) as Record<string, unknown>;
			expect(body).toMatchObject({
				topic: 'ready-topic',
				title: 'readykit · Home: test notification',
				markdown: true,
				priority: 4,
				click: `${APP}/c/${owner.collectionId}`
			});
			expect(body.message).toContain('**Overdue**');
		});

		it('Apprise: title/body/markdown/tag to the apprise-api URL', async () => {
			await testNotifier(ctx.svc, owner, apprise, APP);
			const [hit] = s.hits;
			expect(hit.url).toBe('/notify/apprise');
			expect(JSON.parse(hit.body)).toMatchObject({
				title: 'readykit · Home: test notification',
				type: 'warning',
				format: 'markdown',
				tag: 'family'
			});
		});

		it('a failing endpoint is recorded on the notifier; success clears it', async () => {
			s.state.status = 500;
			expect(await testNotifier(ctx.svc, owner, apprise, APP)).toEqual({
				sent: false,
				error: 'HTTP 500: stub says no'
			});
			expect((await listNotifiers(ctx.svc, owner)).find((n) => n.id === apprise)).toMatchObject({
				last_error: 'HTTP 500: stub says no'
			});
			s.state.status = 200;
			await testNotifier(ctx.svc, owner, apprise, APP);
			expect((await listNotifiers(ctx.svc, owner)).find((n) => n.id === apprise)).toMatchObject({
				last_error: null,
				last_sent_at: ctx.clock.now.toISOString()
			});
		});

		it('an unreachable endpoint is an error, not a crash', async () => {
			const dead = await stub();
			await dead.close();
			const n = await createNotifier(ctx.svc, owner, {
				type: 'webhook',
				name: 'dead',
				url: `${dead.base}/x`,
				enabled: ''
			});
			const r = await testNotifier(ctx.svc, owner, n.id, APP);
			expect(r.sent).toBe(false);
			expect(r.error).toMatch(/ECONNREFUSED|fetch failed|connect/i);
			await deleteNotifier(ctx.svc, owner, n.id);
		});

		it('scheduled run: once a day after the collection’s digest time, enabled notifiers only', async () => {
			await setNotifierEnabled(ctx.svc, owner, apprise, false);
			await updateCollection(ctx.svc, owner, { digest_time: '08:30' });
			// 08:29 in Chicago
			ctx.clock.now = new Date('2026-06-16T13:29:00Z');
			expect(await runDueDigests(ctx.svc, APP)).toEqual({ collections: 0, sent: 0, failed: 0 });
			ctx.clock.now = new Date('2026-06-16T13:30:00Z');
			const r = await runDueDigests(ctx.svc, APP);
			expect(r).toEqual({ collections: 1, sent: 2, failed: 0 });
			expect(s.hits.map((h) => h.url).sort()).toEqual(['/hook', '/sub/path']);
			expect(JSON.parse(s.hits.find((h) => h.url === '/hook')!.body)).toMatchObject({
				event: 'digest'
			});
			// later the same day: nothing more
			ctx.clock.now = new Date('2026-06-16T22:00:00Z');
			expect((await runDueDigests(ctx.svc, APP)).collections).toBe(0);
			expect(s.hits).toHaveLength(2);
			// a failing notifier does not stop the others, and is not retried that day
			s.state.status = 503;
			ctx.clock.now = new Date('2026-06-17T13:31:00Z');
			expect(await runDueDigests(ctx.svc, APP)).toEqual({ collections: 1, sent: 0, failed: 2 });
			expect((await runDueDigests(ctx.svc, APP)).collections).toBe(0);
		});

		it('collections with nothing to report send nothing', async () => {
			const quiet = await ownerWithCollection(ctx.svc);
			await createNotifier(ctx.svc, quiet.access, {
				type: 'webhook',
				name: 'q',
				url: `${s.base}/quiet`
			});
			ctx.clock.now = new Date('2026-06-18T23:00:00Z');
			await runDueDigests(ctx.svc, APP);
			expect(s.hits.filter((h) => h.url === '/quiet')).toEqual([]);
		});

		it('an unexpected error in one notifier is recorded and the others still send', async () => {
			s.state.status = 200;
			const broken = await createNotifier(ctx.svc, owner, {
				type: 'webhook',
				name: 'broken',
				url: `${s.base}/broken`
			});
			// a stored config that no longer parses (e.g. edited by hand) throws outside the sender
			await ctx.svc.db
				.updateTable('notifiers')
				.set({ config: '{not json' })
				.where('id', '=', broken.id)
				.execute();
			const before = s.hits.length;
			ctx.clock.now = new Date('2026-06-19T14:00:00Z');
			// two collections are due (this one and the quiet one from the previous test)
			expect(await runDueDigests(ctx.svc, APP)).toEqual({ collections: 2, sent: 2, failed: 1 });
			expect(
				s.hits
					.slice(before)
					.map((h) => h.url)
					.sort()
			).toEqual(['/hook', '/sub/path']);
			expect((await listNotifiers(ctx.svc, owner)).find((n) => n.id === broken.id)).toMatchObject({
				last_error: expect.stringMatching(/^internal error: /) as string
			});
			await deleteNotifier(ctx.svc, owner, broken.id);
		});
	});

	it('local date and time in a zone', () => {
		expect(localNow('America/Chicago', new Date('2026-06-16T04:59:00Z'))).toEqual({
			date: '2026-06-15',
			time: '23:59'
		});
		expect(localNow('Asia/Kolkata', new Date('2026-06-16T18:45:00Z'))).toEqual({
			date: '2026-06-17',
			time: '00:15'
		});
	});
});
