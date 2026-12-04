/**
 * Notification senders: generic webhook (JSON), ntfy, Apprise (via an apprise-api server).
 * Every request has a 10 s timeout; a non-2xx answer is an error the notifier shows.
 */
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import type { NotifierType } from '../db/schema.ts';
import { digestMarkdown, digestTitle, type Digest } from './digest.ts';

const TIMEOUT_MS = 10_000;
const httpUrl = z
	.string()
	.trim()
	.url()
	.max(2000)
	.refine((u) => /^https?:\/\//i.test(u), 'must be an http(s) URL');
const optSecret = z.preprocess(
	(v) => (v === '' || v == null ? undefined : v),
	z.string().trim().max(500).optional()
);

export const notifierConfigs = {
	webhook: z.object({ url: httpUrl, secret: optSecret }),
	ntfy: z.object({ url: httpUrl, token: optSecret }),
	apprise: z.object({ url: httpUrl, tag: optSecret })
} as const;
export type NotifierConfig = {
	webhook: z.infer<typeof notifierConfigs.webhook>;
	ntfy: z.infer<typeof notifierConfigs.ntfy>;
	apprise: z.infer<typeof notifierConfigs.apprise>;
};

/** Config keys that are secrets: never shown again or written to history. */
export const SECRET_KEYS = ['secret', 'token'] as const;

export class SendError extends Error {}

async function post(url: string, body: string, headers: Record<string, string>): Promise<void> {
	let res: Response;
	try {
		res = await fetch(url, {
			method: 'POST',
			body,
			headers,
			redirect: 'error',
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (e) {
		throw new SendError(
			e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message) : String(e)
		);
	}
	if (!res.ok) {
		const text = (await res.text().catch(() => '')).slice(0, 200);
		throw new SendError(`HTTP ${res.status}${text ? `: ${text}` : ''}`);
	}
}

/** Webhook: the digest as JSON; with a secret, `X-Readykit-Signature: sha256=<hex HMAC of the body>`. */
export async function sendWebhook(cfg: NotifierConfig['webhook'], d: Digest): Promise<void> {
	const body = JSON.stringify(d);
	const headers: Record<string, string> = {
		'content-type': 'application/json',
		'user-agent': 'readykit',
		'x-readykit-event': d.event
	};
	if (cfg.secret)
		headers['x-readykit-signature'] =
			'sha256=' + createHmac('sha256', cfg.secret).update(body).digest('hex');
	await post(cfg.url, body, headers);
}

/**
 * ntfy: JSON publishing to the server root (UTF-8 safe), topic taken from the topic URL
 * (`https://ntfy.sh/my-topic`).
 */
export async function sendNtfy(cfg: NotifierConfig['ntfy'], d: Digest): Promise<void> {
	const u = new URL(cfg.url);
	const parts = u.pathname.split('/').filter(Boolean);
	const topic = parts.pop();
	if (!topic) throw new SendError('the ntfy URL must end with the topic');
	u.pathname = '/' + parts.join('/');
	u.search = '';
	const headers: Record<string, string> = {
		'content-type': 'application/json',
		'user-agent': 'readykit'
	};
	if (cfg.token) headers.authorization = `Bearer ${cfg.token}`;
	await post(
		u.toString(),
		JSON.stringify({
			topic,
			title: digestTitle(d),
			message: digestMarkdown(d),
			markdown: true,
			tags: [d.total > 0 ? 'warning' : 'white_check_mark'],
			priority: d.counts.overdue > 0 ? 4 : 3,
			click: d.url
		}),
		headers
	);
}

/** Apprise: POST to an apprise-api notify URL (e.g. `http://apprise:8000/notify/<key>`). */
export async function sendApprise(cfg: NotifierConfig['apprise'], d: Digest): Promise<void> {
	await post(
		cfg.url,
		JSON.stringify({
			title: digestTitle(d),
			body: digestMarkdown(d),
			type: d.counts.overdue > 0 ? 'warning' : 'info',
			format: 'markdown',
			...(cfg.tag ? { tag: cfg.tag } : {})
		}),
		{ 'content-type': 'application/json', 'user-agent': 'readykit' }
	);
}

export async function send(type: NotifierType, config: unknown, d: Digest): Promise<void> {
	switch (type) {
		case 'webhook':
			return sendWebhook(notifierConfigs.webhook.parse(config), d);
		case 'ntfy':
			return sendNtfy(notifierConfigs.ntfy.parse(config), d);
		case 'apprise':
			return sendApprise(notifierConfigs.apprise.parse(config), d);
	}
}
