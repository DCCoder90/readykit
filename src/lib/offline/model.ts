/** Pure view logic for the read-only offline page (unit-tested; no browser APIs). */
import { addDays, dueState, todayIn } from '../dates.ts';
import type { SnapshotCollection, SnapshotItem } from '../snapshot.ts';

export type OfflineRoute =
	| { view: 'home' }
	| { view: 'label'; slug: string }
	| { view: 'collection'; cid: string }
	| { view: 'locations'; cid: string }
	| { view: 'location'; cid: string; id: string }
	| { view: 'items'; cid: string; q: string }
	| { view: 'item'; cid: string; id: string }
	| { view: 'shopping'; cid: string }
	| { view: 'groups'; cid: string };

const dec = (s: string) => {
	try {
		return decodeURIComponent(s);
	} catch {
		return s;
	}
};

/**
 * The service worker redirects a failed navigation to `/offline#<original path>`, so the hash uses the
 * app's own URL shapes. Pages without an offline view fall back to the nearest one.
 */
export function parseRoute(hash: string): OfflineRoute {
	const raw = hash.replace(/^#/, '');
	const [path, query = ''] = raw.split('?');
	const parts = path.split('/').filter(Boolean).map(dec);
	if (parts[0] === 'l' && parts[1]) return { view: 'label', slug: parts[1] };
	if (parts[0] !== 'c' || !parts[1]) return { view: 'home' };
	const cid = parts[1];
	const [section, id] = [parts[2], parts[3]];
	switch (section) {
		case 'items':
			if (id && id !== 'new') return { view: 'item', cid, id };
			return { view: 'items', cid, q: new URLSearchParams(query).get('q') ?? '' };
		case 'locations':
			return id && id !== 'new' ? { view: 'location', cid, id } : { view: 'locations', cid };
		case 'shopping':
			return { view: 'shopping', cid };
		case 'groups':
			return { view: 'groups', cid };
		default:
			return { view: 'collection', cid };
	}
}

/** Lower case without accents, for client-side search. */
export function normalize(s: string): string {
	return s
		.normalize('NFD')
		.replace(/\p{M}+/gu, '')
		.toLowerCase();
}

export function locationPath(col: SnapshotCollection, id: string | null): string[] {
	const out: string[] = [];
	const seen = new Set<string>();
	let cur = id ? col.locations.find((l) => l.id === id) : undefined;
	while (cur && !seen.has(cur.id)) {
		seen.add(cur.id);
		out.unshift(cur.name);
		const parent = cur.parent_id;
		cur = parent ? col.locations.find((l) => l.id === parent) : undefined;
	}
	return out;
}

/** Location path, then the kits it is inside (outermost first). */
export function itemPlace(col: SnapshotCollection, item: SnapshotItem): string[] {
	const kits: string[] = [];
	const seen = new Set<string>();
	let cur: SnapshotItem | undefined = item;
	while (cur?.parent_item_id && !seen.has(cur.id)) {
		seen.add(cur.id);
		const parentId: string = cur.parent_item_id;
		cur = col.items.find((i) => i.id === parentId);
		if (cur) kits.unshift(cur.name);
	}
	return [...locationPath(col, cur?.location_id ?? null), ...kits];
}

export function searchItems(col: SnapshotCollection, q: string): SnapshotItem[] {
	const words = normalize(q).split(/\s+/).filter(Boolean);
	if (!words.length) return col.items;
	return col.items.filter((i) => {
		const hay = normalize(
			[i.name, i.notes, i.purpose, i.category, ...i.tags, ...itemPlace(col, i)]
				.filter(Boolean)
				.join(' ')
		);
		return words.every((w) => hay.includes(w));
	});
}

export function contentsOf(col: SnapshotCollection, kitId: string): SnapshotItem[] {
	return col.items.filter((i) => i.parent_item_id === kitId);
}

export function overview(col: SnapshotCollection, now: Date = new Date()) {
	const today = todayIn(col.timezone, now);
	const live = new Set(col.items.filter((i) => i.status !== 'retired').map((i) => i.id));
	const points = col.points
		.filter((p) => live.has(p.item_id))
		.map((p) => ({ ...p, state: dueState(p.next_due, today, col.soon_days) }))
		.sort((a, b) => (a.next_due ?? '').localeCompare(b.next_due ?? ''));
	const horizon = addDays(today, col.soon_days);
	return {
		today,
		overdue: points.filter((p) => p.state === 'overdue'),
		dueSoon: points.filter((p) => p.state === 'due' || p.state === 'soon'),
		expiring: col.batches
			.filter(
				(b) => live.has(b.item_id) && b.effective_expiry !== null && b.effective_expiry <= horizon
			)
			.sort((a, b) => (a.effective_expiry ?? '').localeCompare(b.effective_expiry ?? '')),
		kits: col.kits.filter((k) => k.status !== 'ok' && live.has(k.item_id)),
		restock: col.items.filter(
			(i) =>
				live.has(i.id) && (i.restock_flag || (i.min_quantity !== null && i.qty < i.min_quantity))
		)
	};
}
