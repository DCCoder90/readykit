/**
 * The command palette's model (Ctrl+K). Pure — no Svelte, no messages runtime — so it is
 * unit-tested directly and shared with the quick-search endpoint (`services/palette.ts`).
 *
 * Commands (actions and page jumps) are built from the nav registry and filtered in the browser;
 * records (items, locations, …) come from `GET /c/<id>/search.json`.
 */
import type { IconName } from './icons.ts';
import { NAV_ITEMS, navHref, navItem, navVisible, type NavContext, type NavLabel } from './nav.ts';
import { matchesTokens, normalizeText } from './text.ts';

export const PALETTE_KINDS = [
	'item',
	'kit',
	'location',
	'template',
	'group',
	'category',
	'tag'
] as const;
export type PaletteKind = (typeof PALETTE_KINDS)[number];

/** One record found by the quick search. */
export interface PaletteHit {
	kind: PaletteKind;
	id: string;
	name: string;
	/** Secondary text: an item's location, a location's parent. */
	detail: string | null;
	href: string;
	/** The query is exactly one of this item's barcodes. */
	barcode?: true;
}

/** Longest query the palette sends (the items list uses the same cap). */
export const PALETTE_MAX_Q = 200;
/** Wait after the last keystroke before asking the server. */
export const PALETTE_DEBOUNCE_MS = 150;

export type HitGroup = 'items' | 'locations' | 'templates' | 'groups' | 'categories' | 'tags';
export const HIT_GROUP: Record<PaletteKind, HitGroup> = {
	item: 'items',
	kit: 'items',
	location: 'locations',
	template: 'templates',
	group: 'groups',
	category: 'categories',
	tag: 'tags'
};
export const HIT_ICON: Record<PaletteKind, IconName> = {
	item: 'items',
	kit: 'kits',
	location: 'locations',
	template: 'templates',
	group: 'groups',
	category: 'folder',
	tag: 'taxonomy'
};

export type CommandLabel = NavLabel | 'item_new' | 'location_add' | 'theme_toggle';

export interface Command {
	id: string;
	group: 'actions' | 'pages';
	icon: IconName;
	label: CommandLabel;
	/** Where it goes; commands without one run in place (`run`). */
	href?: string;
	run?: 'theme';
}

/** Actions first (create, scan, shop, theme, appearance), then every other page the user may see. */
export function paletteCommands(ctx: NavContext, canWrite: boolean): Command[] {
	const out: Command[] = [];
	const base = ctx.collectionId ? `/c/${ctx.collectionId}` : null;
	if (base && canWrite) {
		out.push({
			id: 'new-item',
			group: 'actions',
			icon: 'plus',
			label: 'item_new',
			href: `${base}/items/new`
		});
		out.push({
			id: 'new-location',
			group: 'actions',
			icon: 'locations',
			label: 'location_add',
			href: `${base}/locations/new`
		});
	}
	const page = (id: string, group: Command['group']) => {
		const item = navItem(id);
		if (item && navVisible(item, ctx))
			out.push({ id, group, icon: item.icon, label: item.label, href: navHref(item, ctx) });
	};
	page('scan', 'actions');
	page('shopping', 'actions');
	out.push({
		id: 'theme',
		group: 'actions',
		icon: 'moon',
		label: 'theme_toggle',
		run: 'theme'
	});
	page('appearance', 'actions');
	const taken = new Set(out.map((c) => c.id));
	for (const item of NAV_ITEMS) if (!taken.has(item.id)) page(item.id, 'pages');
	return out;
}

/** A saved view in the palette: its label is the person's own title, not a message key. */
export interface ViewCommand {
	id: string;
	group: 'views';
	icon: IconName;
	label: string;
	href: string;
}

/** The person's saved views of the current collection, in their order. */
export function viewCommands(
	views: readonly { id: string; name: string; href: string }[]
): ViewCommand[] {
	return views.map((v) => ({
		id: `view:${v.id}`,
		group: 'views',
		icon: 'view',
		label: v.name,
		href: v.href
	}));
}

/** The commands whose (translated) label matches every word of the query. */
export function filterCommands<C>(
	commands: readonly C[],
	tokens: readonly string[],
	labelOf: (c: C) => string
): C[] {
	return commands.filter((c) => matchesTokens(labelOf(c), tokens));
}

/**
 * `text` split into runs, with `hit` on the word prefixes the query matched (for <mark>). Words
 * whose accents change length when normalised are marked whole.
 */
export function highlight(
	text: string,
	tokens: readonly string[]
): { text: string; hit: boolean }[] {
	if (!tokens.length) return [{ text, hit: false }];
	const out: { text: string; hit: boolean }[] = [];
	const push = (t: string, hit: boolean) => {
		if (!t) return;
		const last = out[out.length - 1];
		if (last && last.hit === hit) last.text += t;
		else out.push({ text: t, hit });
	};
	let at = 0;
	for (const m of text.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
		const word = m[0];
		const start = m.index;
		push(text.slice(at, start), false);
		const norm = normalizeText(word);
		const best = Math.max(0, ...tokens.filter((t) => norm.startsWith(t)).map((t) => t.length));
		const len = !best ? 0 : norm.length === word.length ? best : word.length;
		push(word.slice(0, len), true);
		push(word.slice(len), false);
		at = start + word.length;
	}
	push(text.slice(at), false);
	return out;
}

/** The full items list for a query (Ctrl+Enter, and the "all matches" row). */
export function allResultsHref(collectionId: string, q: string): string {
	return `/c/${collectionId}/items?` + new URLSearchParams({ q: q.trim() }).toString();
}
