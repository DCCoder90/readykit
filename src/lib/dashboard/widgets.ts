/**
 * Dashboard widget registry (shared by the server and the client). The user's layout lives in
 * prefs.dashboard.widgets as `{id, hidden}[]`; resolveWidgets() turns whatever is stored into the
 * full, current list, so widgets added later appear (shown) and removed ones are dropped.
 */
import type { Prefs } from '../prefs.ts';

/** The stats sections a widget needs (see services/metrics.ts STATS_SECTIONS). */
export type WidgetStats = 'counts' | 'kits' | 'readiness' | 'expiries' | 'usage';

/** Grid width from 768px up: full row, half, or a third (from 1024px). Phones: always full. */
export type WidgetSize = 'full' | 'half' | 'third';

export interface WidgetDef {
	id: string;
	size: WidgetSize;
	stats: readonly WidgetStats[];
}

/** Ordered: this is the default layout. */
export const WIDGETS = [
	{ id: 'kpis', size: 'full', stats: ['counts', 'usage'] },
	{ id: 'attention', size: 'full', stats: [] },
	{ id: 'readiness', size: 'third', stats: ['readiness'] },
	{ id: 'expiry_chart', size: 'third', stats: ['expiries'] },
	{ id: 'kit_donut', size: 'third', stats: ['kits'] },
	{ id: 'usage_chart', size: 'full', stats: ['usage'] },
	{ id: 'groups', size: 'full', stats: [] },
	{ id: 'expiring', size: 'half', stats: [] },
	{ id: 'rotate', size: 'half', stats: [] },
	{ id: 'restock', size: 'half', stats: [] },
	{ id: 'first_test', size: 'half', stats: [] }
] as const satisfies readonly WidgetDef[];

export type WidgetId = (typeof WIDGETS)[number]['id'];
export type WidgetPref = Prefs['dashboard']['widgets'][number];
export interface ResolvedWidget extends WidgetDef {
	id: WidgetId;
	hidden: boolean;
}

const BY_ID = new Map<string, WidgetDef>(WIDGETS.map((w) => [w.id, w]));

export function isWidgetId(id: string): id is WidgetId {
	return BY_ID.has(id);
}

/**
 * The user's layout: stored entries in stored order (unknown ids and duplicates dropped), then
 * every widget the stored list does not mention, shown, in registry order.
 */
export function resolveWidgets(stored: readonly WidgetPref[] | undefined): ResolvedWidget[] {
	const out: ResolvedWidget[] = [];
	const seen = new Set<string>();
	for (const w of stored ?? []) {
		const def = BY_ID.get(w.id);
		if (!def || seen.has(w.id)) continue;
		seen.add(w.id);
		out.push({ ...def, id: w.id as WidgetId, hidden: !!w.hidden });
	}
	for (const def of WIDGETS) if (!seen.has(def.id)) out.push({ ...def, hidden: false });
	return out;
}

/** Swaps `id` with its neighbour; unchanged at either end or for an unknown id. */
export function moveWidget(
	list: readonly ResolvedWidget[],
	id: string,
	dir: 'up' | 'down'
): ResolvedWidget[] {
	const out = [...list];
	const at = out.findIndex((w) => w.id === id);
	const to = dir === 'up' ? at - 1 : at + 1;
	if (at < 0 || to < 0 || to >= out.length) return out;
	[out[at], out[to]] = [out[to], out[at]];
	return out;
}

/** What is stored: every widget, in order, with its hidden flag. */
export function toPrefs(list: readonly ResolvedWidget[]): WidgetPref[] {
	return list.map((w) => ({ id: w.id, hidden: w.hidden }));
}

/** The stats sections the visible widgets need (none when no chart or tile is shown). */
export function statsFor(list: readonly ResolvedWidget[]): WidgetStats[] {
	const want = new Set<WidgetStats>();
	for (const w of list) if (!w.hidden) for (const s of w.stats) want.add(s);
	return [...want];
}
