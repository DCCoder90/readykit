/**
 * Navigation registry: every page the shell links to (sidebar, /more, landing page, later the
 * command palette). Pure — no Svelte, no messages runtime — so it is unit-tested directly.
 *
 * Labels are message keys (messages/en.json); components call `m[item.label]()`.
 */
import type { IconName } from './icons.ts';
import type { Prefs } from './prefs.ts';

export const NAV_SECTIONS = ['inventory', 'plan', 'organize', 'account'] as const;
export type NavSection = (typeof NAV_SECTIONS)[number];

export type NavLabel =
	| 'nav_home'
	| 'nav_items'
	| 'nav_locations'
	| 'nav_scan'
	| 'nav_shopping'
	| 'groups_title'
	| 'nav_kits'
	| 'nav_inspections'
	| 'templates_title'
	| 'taxonomy_title'
	| 'labels_title'
	| 'history_title'
	| 'trash_title'
	| 'collection_settings'
	| 'user_settings'
	| 'appearance_title'
	| 'admin_title';

export interface NavItem {
	id: string;
	section: NavSection;
	icon: IconName;
	label: NavLabel;
	/** `collection`: `path` is below `/c/<id>`; `global`: `path` is absolute. */
	scope: 'collection' | 'global';
	path: string;
	/** Extra query parameters that must match for the entry to be the current page. */
	query?: Record<string, string>;
	/** Current only on the exact path (not on pages below it). */
	exact?: boolean;
	requires?: 'owner' | 'admin';
	/** Cannot be hidden. */
	fixed?: boolean;
	/** Offered as a landing page. */
	landing?: boolean;
	/** Already one of the five bottom-nav tabs (so /more does not repeat it). */
	tab?: boolean;
}

export const NAV_ITEMS: readonly NavItem[] = [
	// prettier-ignore
	{ id: 'home', section: 'inventory', icon: 'home', label: 'nav_home', scope: 'collection', path: '', exact: true, fixed: true, tab: true },
	// prettier-ignore
	{ id: 'items', section: 'inventory', icon: 'items', label: 'nav_items', scope: 'collection', path: '/items', landing: true, tab: true },
	// prettier-ignore
	{ id: 'locations', section: 'inventory', icon: 'locations', label: 'nav_locations', scope: 'collection', path: '/locations', landing: true, tab: true },
	// prettier-ignore
	{ id: 'scan', section: 'inventory', icon: 'scan', label: 'nav_scan', scope: 'collection', path: '/scan', landing: true },
	// prettier-ignore
	{ id: 'shopping', section: 'inventory', icon: 'shopping', label: 'nav_shopping', scope: 'collection', path: '/shopping', landing: true, tab: true },
	// prettier-ignore
	{ id: 'groups', section: 'plan', icon: 'groups', label: 'groups_title', scope: 'collection', path: '/groups', landing: true },
	// prettier-ignore
	{ id: 'kits', section: 'plan', icon: 'kits', label: 'nav_kits', scope: 'collection', path: '/items', query: { kits: '1' }, exact: true, landing: true },
	// prettier-ignore
	{ id: 'inspections', section: 'plan', icon: 'inspections', label: 'nav_inspections', scope: 'collection', path: '/inspections', landing: true },
	// prettier-ignore
	{ id: 'templates', section: 'plan', icon: 'templates', label: 'templates_title', scope: 'collection', path: '/templates', landing: true },
	// prettier-ignore
	{ id: 'taxonomy', section: 'organize', icon: 'taxonomy', label: 'taxonomy_title', scope: 'collection', path: '/taxonomy' },
	// prettier-ignore
	{ id: 'labels', section: 'organize', icon: 'labels', label: 'labels_title', scope: 'collection', path: '/labels' },
	// prettier-ignore
	{ id: 'history', section: 'organize', icon: 'history', label: 'history_title', scope: 'collection', path: '/history', landing: true },
	// prettier-ignore
	{ id: 'trash', section: 'organize', icon: 'trash', label: 'trash_title', scope: 'collection', path: '/trash' },
	// prettier-ignore
	{ id: 'collection_settings', section: 'account', icon: 'collection', label: 'collection_settings', scope: 'collection', path: '/settings', requires: 'owner' },
	// prettier-ignore
	{ id: 'settings', section: 'account', icon: 'user', label: 'user_settings', scope: 'global', path: '/settings', exact: true, fixed: true },
	// prettier-ignore
	{ id: 'appearance', section: 'account', icon: 'appearance', label: 'appearance_title', scope: 'global', path: '/settings/appearance' },
	// prettier-ignore
	{ id: 'admin', section: 'account', icon: 'admin', label: 'admin_title', scope: 'global', path: '/admin', requires: 'admin' }
];

/** Who is looking, and in which collection (null outside one, e.g. on /settings with none). */
export interface NavContext {
	collectionId: string | null;
	role: 'owner' | 'editor' | 'viewer' | null;
	isAdmin: boolean;
}

export const LANDING_DEFAULT = 'dashboard';

export function navItem(id: string): NavItem | undefined {
	return NAV_ITEMS.find((i) => i.id === id);
}

/** Whether `ctx` may see the entry at all (role rules; collection entries need a collection). */
export function navVisible(item: NavItem, ctx: NavContext): boolean {
	if (item.scope === 'collection' && !ctx.collectionId) return false;
	if (item.requires === 'owner' && ctx.role !== 'owner') return false;
	if (item.requires === 'admin' && !ctx.isAdmin) return false;
	return true;
}

export function navHref(item: NavItem, ctx: NavContext): string {
	const path = item.scope === 'collection' ? `/c/${ctx.collectionId ?? ''}${item.path}` : item.path;
	const qs = item.query ? '?' + new URLSearchParams(item.query).toString() : '';
	return path + qs;
}

function pathOf(item: NavItem, ctx: NavContext): string {
	return item.scope === 'collection' ? `/c/${ctx.collectionId ?? ''}${item.path}` : item.path;
}

/**
 * The id of the entry for the page at `url` (at most one): the longest matching path wins, and an
 * entry with a query (Kits) beats the plain one (Items) when its parameters match.
 */
export function currentNavId(
	ctx: NavContext,
	url: { pathname: string; searchParams: Pick<URLSearchParams, 'get'> }
): string | null {
	let best: { id: string; score: number } | null = null;
	for (const item of NAV_ITEMS) {
		if (!navVisible(item, ctx)) continue;
		const path = pathOf(item, ctx);
		const onPath = item.exact
			? url.pathname === path
			: url.pathname === path || url.pathname.startsWith(path + '/');
		if (!onPath) continue;
		if (item.query && !Object.entries(item.query).every(([k, v]) => url.searchParams.get(k) === v))
			continue;
		const score = path.length * 2 + (item.query ? 1 : 0);
		if (!best || score > best.score) best = { id: item.id, score };
	}
	return best?.id ?? null;
}

/** Every registry id in the user's order: ordered ids first, the rest in registry order. */
export function orderedIds(order: readonly string[]): string[] {
	const known = new Set(NAV_ITEMS.map((i) => i.id));
	const seen = new Set<string>();
	const out: string[] = [];
	for (const id of order) {
		if (known.has(id) && !seen.has(id)) {
			seen.add(id);
			out.push(id);
		}
	}
	for (const i of NAV_ITEMS) if (!seen.has(i.id)) out.push(i.id);
	return out;
}

/** The visible entries in the user's order (hidden ones included), grouped by section. */
export function orderedSections(
	ctx: NavContext,
	nav: Prefs['nav']
): { id: NavSection; items: NavItem[] }[] {
	const items = orderedIds(nav.order)
		.map((id) => navItem(id))
		.filter((i): i is NavItem => !!i && navVisible(i, ctx));
	return NAV_SECTIONS.map((id) => ({ id, items: items.filter((i) => i.section === id) })).filter(
		(s) => s.items.length
	);
}

export function isHidden(item: NavItem, nav: Prefs['nav']): boolean {
	return !item.fixed && nav.hidden.includes(item.id);
}

export interface NavModel {
	/** Pinned entries, shown first (and not repeated in their section). */
	pinned: NavItem[];
	sections: { id: NavSection; items: NavItem[] }[];
}

/** What the sidebar shows: hidden entries removed (except fixed ones), pinned ones on top. */
export function applyNavPrefs(ctx: NavContext, nav: Prefs['nav']): NavModel {
	const sections = orderedSections(ctx, nav).map((s) => ({
		id: s.id,
		items: s.items.filter((i) => !isHidden(i, nav))
	}));
	const pinned = sections
		.flatMap((s) => s.items)
		.filter((i) => nav.pinned.includes(i.id))
		.sort((a, b) => nav.pinned.indexOf(a.id) - nav.pinned.indexOf(b.id));
	const pinnedIds = new Set(pinned.map((i) => i.id));
	return {
		pinned,
		sections: sections
			.map((s) => ({ id: s.id, items: s.items.filter((i) => !pinnedIds.has(i.id)) }))
			.filter((s) => s.items.length)
	};
}

/** Moves `id` one place up or down within its section; returns the full new order. */
export function moveNav(
	ctx: NavContext,
	order: readonly string[],
	id: string,
	dir: 'up' | 'down'
): string[] {
	const all = orderedIds(order);
	const item = navItem(id);
	if (!item) return all;
	const peers = all.filter((x) => {
		const i = navItem(x);
		return !!i && i.section === item.section && navVisible(i, ctx);
	});
	const at = peers.indexOf(id);
	const other = peers[dir === 'up' ? at - 1 : at + 1];
	if (at < 0 || !other) return all;
	const a = all.indexOf(id);
	const b = all.indexOf(other);
	[all[a], all[b]] = [all[b], all[a]];
	return all;
}

/** Drops unknown ids (and fixed entries from `hidden`), keeping the first of any duplicates. */
export function cleanNav(nav: Prefs['nav']): Prefs['nav'] {
	const known = (ids: readonly string[], ok: (i: NavItem) => boolean = () => true) =>
		[...new Set(ids)].filter((id) => {
			const i = navItem(id);
			return !!i && ok(i);
		});
	return {
		order: known(nav.order),
		hidden: known(nav.hidden, (i) => !i.fixed),
		pinned: known(nav.pinned)
	};
}

/** Landing page choices for `ctx`: the dashboard, then each visible landing entry. */
export function landingChoices(ctx: NavContext): NavItem[] {
	return NAV_ITEMS.filter((i) => i.landing && navVisible(i, ctx));
}

/** Where `/` sends the user: the landing entry's page, or null for the dashboard. */
export function landingHref(landing: string, ctx: NavContext): string | null {
	if (landing === LANDING_DEFAULT) return null;
	const item = navItem(landing);
	if (!item?.landing || !navVisible(item, ctx)) return null;
	return navHref(item, ctx);
}
