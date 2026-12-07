/**
 * The daily reminder digest (PLAN › Reminders): overdue, due within N days, expiring within N days,
 * rotate soon, kits expired/incomplete, restock. One digest per enabled notifier (N = its lead days).
 */
import { m } from '#lib/paraglide/messages.js';
import type { NotifierType } from '../db/schema.ts';
import { dashboard, type DueRow, type ExpiryRow, type RestockRow } from '../services/dashboard.ts';
import type { Access, Svc } from '../services/context.ts';
import { kitStateText } from '#lib/labels.ts';

export interface DigestItem {
	title: string;
	date?: string;
	url: string;
}

export interface Digest {
	/** documented webhook payload: see docs/self-hosting/notifications.md */
	event: 'digest' | 'test';
	collection: { id: string; name: string };
	generated_at: string;
	today: string;
	lead_days: number;
	url: string;
	counts: Record<SectionKey, number>;
	total: number;
	sections: Record<SectionKey, DigestItem[]>;
}

export const SECTION_KEYS = [
	'overdue',
	'due_soon',
	'expiring',
	'rotate_soon',
	'kits',
	'restock'
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

/** The access the scheduler reads a collection with (read-only, no user). */
export async function systemAccess(svc: Svc, collectionId: string): Promise<Access> {
	const c = await svc.db
		.selectFrom('collections')
		.select(['timezone', 'default_unit_system'])
		.where('id', '=', collectionId)
		.executeTakeFirstOrThrow();
	return {
		userId: 'system',
		collectionId,
		role: 'viewer',
		timezone: c.timezone,
		unitSystem: c.default_unit_system
	};
}

export async function buildDigest(
	svc: Svc,
	collectionId: string,
	leadDays: number,
	appUrl: string,
	event: Digest['event'] = 'digest'
): Promise<Digest> {
	const access = await systemAccess(svc, collectionId);
	const coll = await svc.db
		.selectFrom('collections')
		.select(['id', 'name'])
		.where('id', '=', collectionId)
		.executeTakeFirstOrThrow();
	const d = await dashboard(svc, access, { soonDays: leadDays });
	const base = `${appUrl}/c/${collectionId}`;
	const item = (id: string) => `${base}/items/${id}`;
	const due = (r: DueRow): DigestItem => ({
		title: m.digest_point({ point: r.point_name, item: r.item_name }),
		date: r.next_due,
		url: item(r.item_id)
	});
	const expiry = (r: ExpiryRow): DigestItem => ({
		title: m.digest_batch({ item: r.item_name, quantity: `${r.quantity} ${r.unit}` }),
		date: r.effective_expiry,
		url: item(r.item_id)
	});
	const restock = (r: RestockRow): DigestItem => ({
		title: r.note ? `${r.name} — ${r.note}` : r.name,
		url: item(r.id)
	});
	const sections: Record<SectionKey, DigestItem[]> = {
		overdue: d.overdue.map(due),
		due_soon: d.dueSoon.map(due),
		expiring: d.expiring.map(expiry),
		rotate_soon: d.rotateSoon.map(expiry),
		kits: d.kits
			.filter((k) => k.status === 'expired' || k.status === 'incomplete')
			.map((k) => ({ title: `${k.name} — ${kitStateText(k.status)}`, url: item(k.id) })),
		restock: d.restock.map(restock)
	};
	const counts = Object.fromEntries(SECTION_KEYS.map((k) => [k, sections[k].length])) as Record<
		SectionKey,
		number
	>;
	return {
		event,
		collection: { id: coll.id, name: coll.name },
		generated_at: svc.now().toISOString(),
		today: d.today,
		lead_days: leadDays,
		url: base,
		counts,
		total: SECTION_KEYS.reduce((n, k) => n + counts[k], 0),
		sections
	};
}

export function sectionTitle(k: SectionKey, leadDays: number): string {
	switch (k) {
		case 'overdue':
			return m.digest_overdue();
		case 'due_soon':
			return m.digest_due_soon({ days: leadDays });
		case 'expiring':
			return m.digest_expiring({ days: leadDays });
		case 'rotate_soon':
			return m.digest_rotate_soon();
		case 'kits':
			return m.digest_kits();
		case 'restock':
			return m.digest_restock();
	}
}

export function digestTitle(d: Digest): string {
	if (d.event === 'test') return m.digest_test_title({ collection: d.collection.name });
	return m.digest_title({ collection: d.collection.name, count: d.total });
}

/** Markdown body for ntfy / Apprise. */
export function digestMarkdown(d: Digest): string {
	const out: string[] = [];
	if (d.event === 'test') out.push(m.digest_test_body(), '');
	for (const k of SECTION_KEYS) {
		const rows = d.sections[k];
		if (!rows.length) continue;
		out.push(`**${sectionTitle(k, d.lead_days)}**`);
		for (const r of rows.slice(0, 20)) out.push(`- ${r.date ? `${r.date} · ` : ''}${r.title}`);
		if (rows.length > 20) out.push(`- ${m.digest_more({ count: rows.length - 20 })}`);
		out.push('');
	}
	if (d.total === 0 && d.event === 'test') out.push(m.digest_nothing());
	out.push(d.url);
	return out.join('\n').trim();
}

export type { NotifierType };
