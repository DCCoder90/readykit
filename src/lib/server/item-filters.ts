/**
 * The items list query, as a URL: `parseItemQuery` turns search params into a canonical
 * `{filters, sort}` and `toQueryString` turns that back into a canonical query string (fixed
 * parameter order, defaults left out), so two URLs that mean the same list give the same string.
 * Shared by the items page, the CSV export and saved views.
 *
 * Parameters: q, location, category, tag (repeated: items with every tag; sorted, at most
 * MAX_TAG_FILTERS), status, consumable (yes | no), kits=1, attention, sort, dir.
 */
import type { ItemFilters } from './services/items.ts';

export const SORT_KEYS = ['name', 'quantity', 'due', 'expiry', 'updated', 'location'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDir = 'asc' | 'desc';

export const ATTENTION_KINDS = ['overdue', 'due_soon', 'expiring', 'expired', 'restock'] as const;
export type AttentionKind = (typeof ATTENTION_KINDS)[number];

export const ITEM_STATUSES = ['active', 'on_order', 'retired'] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const CONSUMABLE_FILTERS = ['yes', 'no'] as const;
export type ConsumableFilter = (typeof CONSUMABLE_FILTERS)[number];

/** The direction a sort key uses when `dir` is not given (newest first for `updated`). */
export const DEFAULT_DIR: Record<SortKey, SortDir> = {
	name: 'asc',
	quantity: 'asc',
	due: 'asc',
	expiry: 'asc',
	updated: 'desc',
	location: 'asc'
};

export interface ItemQueryFilters {
	/** trimmed search text; '' = no search */
	q: string;
	location?: string;
	category?: string;
	/** tag ids, sorted and unique; absent when not filtering by tag */
	tags?: string[];
	status?: ItemStatus;
	consumable?: ConsumableFilter;
	kits: boolean;
	attention?: AttentionKind;
}

export interface ItemSort {
	key: SortKey;
	dir: SortDir;
}

export interface ItemQuery {
	filters: ItemQueryFilters;
	/** undefined = the default order (name, or relevance when searching) */
	sort?: ItemSort;
}

const MAX_Q = 200;
/** Most tags one list can be filtered by. */
export const MAX_TAG_FILTERS = 20;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

const pick = <T extends string>(list: readonly T[], v: string | null): T | undefined =>
	list.find((x) => x === v);
const id = (v: string | null): string | undefined => (v && ID.test(v) ? v : undefined);

/** Search params (or a query string, with or without `?`) → canonical query. Unknown or invalid values are dropped. */
export function parseItemQuery(input: URLSearchParams | string): ItemQuery {
	const p = typeof input === 'string' ? new URLSearchParams(input.replace(/^\?/, '')) : input;
	const kits = p.get('kits');
	const filters: ItemQueryFilters = {
		q: (p.get('q') ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_Q),
		kits: kits === '1' || kits === 'true'
	};
	const location = id(p.get('location'));
	if (location) filters.location = location;
	const category = id(p.get('category'));
	if (category) filters.category = category;
	const tags = [
		...new Set(
			p
				.getAll('tag')
				.map(id)
				.filter((t) => t !== undefined)
		)
	]
		.sort()
		.slice(0, MAX_TAG_FILTERS);
	if (tags.length) filters.tags = tags;
	const status = pick(ITEM_STATUSES, p.get('status'));
	if (status) filters.status = status;
	const consumable = pick(CONSUMABLE_FILTERS, p.get('consumable'));
	if (consumable) filters.consumable = consumable;
	const attention = pick(ATTENTION_KINDS, p.get('attention'));
	if (attention) filters.attention = attention;
	const key = pick(SORT_KEYS, p.get('sort'));
	const query: ItemQuery = { filters };
	if (key)
		query.sort = { key, dir: pick(['asc', 'desc'] as const, p.get('dir')) ?? DEFAULT_DIR[key] };
	return query;
}

/** Canonical query string without `?` ('' for the unfiltered list). */
export function toQueryString(query: ItemQuery): string {
	const f = query.filters;
	const out = new URLSearchParams();
	const q = f.q.trim();
	if (q) out.set('q', q);
	if (f.location) out.set('location', f.location);
	if (f.category) out.set('category', f.category);
	for (const t of f.tags ?? []) out.append('tag', t);
	if (f.status) out.set('status', f.status);
	if (f.consumable) out.set('consumable', f.consumable);
	if (f.kits) out.set('kits', '1');
	if (f.attention) out.set('attention', f.attention);
	if (query.sort) {
		out.set('sort', query.sort.key);
		if (query.sort.dir !== DEFAULT_DIR[query.sort.key]) out.set('dir', query.sort.dir);
	}
	return out.toString();
}

/**
 * The same query with one change (sort, a filter removed, or one tag of the tag filter removed);
 * for header and chip links.
 */
export function withQuery(
	query: ItemQuery,
	change: { sort?: ItemSort | null; drop?: keyof ItemQueryFilters; dropTag?: string }
): ItemQuery {
	const filters = { ...query.filters };
	if (change.dropTag) {
		const rest = (filters.tags ?? []).filter((t) => t !== change.dropTag);
		if (rest.length) filters.tags = rest;
		else delete filters.tags;
	}
	if (change.drop === 'q') filters.q = '';
	else if (change.drop === 'kits') filters.kits = false;
	else if (change.drop) delete filters[change.drop];
	const sort = change.sort === undefined ? query.sort : (change.sort ?? undefined);
	return sort ? { filters, sort } : { filters };
}

/** The sort a column header links to: the other direction when already sorted by it. */
export function nextSort(query: ItemQuery, key: SortKey): ItemSort {
	const cur = query.sort;
	if (cur?.key === key) return { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' };
	return { key, dir: DEFAULT_DIR[key] };
}

/** `listItems` options for a query (the location filter includes sub-locations). */
export function toListOptions(query: ItemQuery, limit: number): ItemFilters {
	const f = query.filters;
	return {
		q: f.q || undefined,
		locationId: f.location,
		subtree: true,
		categoryId: f.category,
		tagIds: f.tags,
		status: f.status,
		consumable: f.consumable ? f.consumable === 'yes' : undefined,
		kitsOnly: f.kits,
		attention: f.attention,
		sort: query.sort,
		limit
	};
}
