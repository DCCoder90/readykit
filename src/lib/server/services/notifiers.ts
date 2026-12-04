/**
 * Notifiers of a collection (owner-managed): webhook, ntfy, Apprise. Secrets (webhook secret, ntfy
 * token) are stored because they are needed to send, but are never shown again or written to the
 * change history (D-74).
 */
import { z } from 'zod';
import type { NotifierType, Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { notifierConfigs, SECRET_KEYS, send, SendError } from '../notify/senders.ts';
import { buildDigest } from '../notify/digest.ts';
import { assertOwner, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { boolish, parse, reqText } from './validate.ts';

export type Notifier = Row<'notifiers'>;

export interface NotifierView {
	id: string;
	type: NotifierType;
	name: string;
	/** the URL with credentials masked; `has_secret` says whether a secret/token is set */
	url: string;
	has_secret: boolean;
	lead_days: number;
	enabled: boolean;
	last_sent_at: string | null;
	last_error: string | null;
}

const TYPES = ['webhook', 'ntfy', 'apprise'] as const;

const notifierInput = z.object({
	type: z.enum(TYPES),
	name: reqText(100),
	lead_days: z.coerce.number().int().min(1).max(365).default(14),
	enabled: boolish.default(true)
});

function parseConfig(type: NotifierType, raw: Record<string, unknown>) {
	const r = notifierConfigs[type].safeParse(raw);
	if (!r.success)
		throw new AppError(
			'validation',
			'invalid notifier settings',
			r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
		);
	return r.data;
}

/** The stored settings; an unreadable value (hand-edited row) reads as empty instead of failing. */
function readConfig(n: Notifier): Record<string, unknown> {
	try {
		const v: unknown = JSON.parse(n.config);
		return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
	} catch {
		return {};
	}
}

const MASK = '•••';

/**
 * A notifier URL as it may be shown: credentials in the URL (`user:pass@`), the Apprise key
 * (`/notify/<key>`) and the ntfy topic (on a public server the topic name is the password) are
 * masked (D-74).
 */
export function maskUrl(type: NotifierType, raw: string): string {
	let u: URL;
	try {
		u = new URL(raw);
	} catch {
		return raw ? MASK : '';
	}
	if (u.username || u.password) {
		u.username = MASK;
		u.password = '';
	}
	const parts = u.pathname.split('/');
	const last = parts.length - 1;
	if (type === 'apprise') {
		const i = parts.indexOf('notify');
		if (i >= 0 && parts[i + 1]) parts[i + 1] = MASK;
	} else if (type === 'ntfy' && parts[last]) {
		parts[last] = parts[last].slice(0, 2) + MASK;
	}
	u.pathname = parts.join('/');
	u.search = u.search ? `?${MASK}` : '';
	return decodeURI(u.toString());
}

const redact = (n: Notifier) => {
	const cfg = readConfig(n);
	for (const k of SECRET_KEYS) if (cfg[k]) cfg[k] = MASK;
	if (typeof cfg.url === 'string') cfg.url = maskUrl(n.type, cfg.url);
	return { ...n, config: JSON.stringify(cfg) };
};

function view(n: Notifier): NotifierView {
	const cfg = readConfig(n);
	return {
		id: n.id,
		type: n.type,
		name: n.name,
		url: typeof cfg.url === 'string' ? maskUrl(n.type, cfg.url) : '',
		has_secret: SECRET_KEYS.some((k) => !!cfg[k]),
		lead_days: n.lead_days,
		enabled: !!n.enabled,
		last_sent_at: n.last_sent_at,
		last_error: n.last_error
	};
}

export async function listNotifiers(svc: Svc, access: Access): Promise<NotifierView[]> {
	assertOwner(access);
	const rows = await svc.db
		.selectFrom('notifiers')
		.selectAll()
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.orderBy('created_at')
		.execute();
	return rows.map(view);
}

async function getNotifier(svc: Svc, access: Access, id: string): Promise<Notifier> {
	const n = await svc.db
		.selectFrom('notifiers')
		.selectAll()
		.where('id', '=', id)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.executeTakeFirst();
	if (!n) throw new AppError('not_found', 'notifier not found');
	return n;
}

/** Input: type, name, lead_days, enabled, and the type's settings (url, secret | token | tag). */
export async function createNotifier(
	svc: Svc,
	access: Access,
	raw: Record<string, unknown>
): Promise<NotifierView> {
	assertOwner(access);
	const data = parse(notifierInput, raw);
	const config = parseConfig(data.type, raw);
	return tx(svc, async (s) => {
		const now = nowIso(s);
		const row: Notifier = {
			id: newId(),
			collection_id: access.collectionId,
			type: data.type,
			name: data.name,
			config: JSON.stringify(config),
			lead_days: data.lead_days,
			enabled: data.enabled ? 1 : 0,
			last_sent_at: null,
			last_error: null,
			created_at: now,
			updated_at: now,
			deleted_at: null
		};
		await s.db.insertInto('notifiers').values(row).execute();
		await recordHistory(s, access, 'notifier', row.id, 'create', null, redact(row));
		return view(row);
	});
}

export async function setNotifierEnabled(
	svc: Svc,
	access: Access,
	id: string,
	enabled: boolean
): Promise<void> {
	assertOwner(access);
	await tx(svc, async (s) => {
		const before = await getNotifier(s, access, id);
		const after = { ...before, enabled: enabled ? 1 : 0, updated_at: nowIso(s) };
		await s.db
			.updateTable('notifiers')
			.set({ enabled: after.enabled, updated_at: after.updated_at })
			.where('id', '=', id)
			.execute();
		await recordHistory(s, access, 'notifier', id, 'update', redact(before), redact(after));
	});
}

/** Removes a notifier (no trash: it holds no inventory data, and its secret should go). */
export async function deleteNotifier(svc: Svc, access: Access, id: string): Promise<void> {
	assertOwner(access);
	await tx(svc, async (s) => {
		const before = await getNotifier(s, access, id);
		await s.db.deleteFrom('notifiers').where('id', '=', id).execute();
		await recordHistory(s, access, 'notifier', id, 'delete', redact(before), null);
	});
}

async function deliver(
	svc: Svc,
	n: Notifier,
	appUrl: string,
	event: 'digest' | 'test'
): Promise<{ sent: boolean; error: string | null }> {
	const digest = await buildDigest(svc, n.collection_id, n.lead_days, appUrl, event);
	if (event === 'digest' && digest.total === 0) return { sent: false, error: null };
	let error: string | null = null;
	try {
		await send(n.type, JSON.parse(n.config), digest);
	} catch (e) {
		if (!(e instanceof SendError) && !(e instanceof z.ZodError)) throw e;
		error = e.message.slice(0, 500);
	}
	await svc.db
		.updateTable('notifiers')
		.set(error ? { last_error: error } : { last_sent_at: nowIso(svc), last_error: null })
		.where('id', '=', n.id)
		.execute();
	return { sent: !error, error };
}

/** Sends a test message now (the current digest, even when it is empty). */
export async function testNotifier(
	svc: Svc,
	access: Access,
	id: string,
	appUrl: string
): Promise<{ sent: boolean; error: string | null }> {
	assertOwner(access);
	return deliver(svc, await getNotifier(svc, access, id), appUrl, 'test');
}

/** Local date and HH:MM of an instant in a time zone. */
export function localNow(timeZone: string, at: Date): { date: string; time: string } {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).formatToParts(at);
	const p = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
	return { date: `${p('year')}-${p('month')}-${p('day')}`, time: `${p('hour')}:${p('minute')}` };
}

/**
 * Sends today's digests of every collection whose digest time has passed (collection time zone)
 * and that has not had one today. Each collection is claimed with a conditional update first, so
 * two instances never both send. A failed send is recorded on the notifier and not retried until
 * the next day (D-75). Collections with nothing to report send nothing.
 */
export async function runDueDigests(
	svc: Svc,
	appUrl: string
): Promise<{ collections: number; sent: number; failed: number }> {
	const now = svc.now();
	const collections = await svc.db
		.selectFrom('collections')
		.select(['id', 'timezone', 'digest_time', 'last_digest_on'])
		.where('deleted_at', 'is', null)
		.execute();
	let ran = 0;
	let sent = 0;
	let failed = 0;
	for (const c of collections) {
		const local = localNow(c.timezone, now);
		if (c.last_digest_on === local.date || local.time < c.digest_time) continue;
		const claim = await svc.db
			.updateTable('collections')
			.set({ last_digest_on: local.date })
			.where('id', '=', c.id)
			.where((eb) =>
				eb.or([eb('last_digest_on', 'is', null), eb('last_digest_on', '!=', local.date)])
			)
			.executeTakeFirst();
		if (Number(claim.numUpdatedRows) !== 1) continue;
		ran++;
		const notifiers = await svc.db
			.selectFrom('notifiers')
			.selectAll()
			.where('collection_id', '=', c.id)
			.where('deleted_at', 'is', null)
			.where('enabled', '=', 1)
			.execute();
		for (const n of notifiers) {
			// one notifier's unexpected failure (bad stored config, a database hiccup) must not
			// cost the other notifiers or collections their digest
			let r: { sent: boolean; error: string | null };
			try {
				r = await deliver(svc, n, appUrl, 'digest');
			} catch (e) {
				const error = `internal error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500);
				console.error(`digest for notifier ${n.id} failed`, e);
				await svc.db
					.updateTable('notifiers')
					.set({ last_error: error })
					.where('id', '=', n.id)
					.execute()
					.catch(() => undefined);
				r = { sent: false, error };
			}
			if (r.sent) sent++;
			if (r.error) failed++;
		}
	}
	return { collections: ran, sent, failed };
}
