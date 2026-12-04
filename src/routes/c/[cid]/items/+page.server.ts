import {
	nextSort,
	parseItemQuery,
	SORT_KEYS,
	toQueryString,
	withQuery,
	type ItemQuery,
	type ItemQueryFilters,
	type SortKey
} from '#lib/server/item-filters.ts';
import { loadItemTable } from '#lib/server/item-table.ts';
import { locationTree } from '#lib/server/services/locations.ts';
import { listTaxonomy } from '#lib/server/services/taxonomy.ts';
import { primaryPhotos } from '#lib/server/services/attachments.ts';
import { todayIn } from '#lib/server/services/time.ts';
import { dateOfTimestamp } from '#lib/dates.ts';
import { createView } from '#lib/server/services/views.ts';
import { act, collectionAccess, field } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

/** Rows shown on the page; the CSV export takes more. */
const PAGE_LIMIT = 500;

/** Search / browse with filters, sortable columns and an export link. */
export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const query = parseItemQuery(event.url.searchParams);
	const path = `/c/${access.collectionId}/items`;
	const href = (q: ItemQuery) => {
		const s = toQueryString(q);
		return s ? `${path}?${s}` : path;
	};
	const { rows, capped } = await loadItemTable(svc, access, query, PAGE_LIMIT);
	const coll = await svc.db
		.selectFrom('collections')
		.select('digest_days')
		.where('id', '=', access.collectionId)
		.executeTakeFirstOrThrow();

	const sortLinks = Object.fromEntries(
		SORT_KEYS.map((key) => [
			key,
			{
				href: href(withQuery(query, { sort: nextSort(query, key) })),
				dir: query.sort?.key === key ? query.sort.dir : undefined
			}
		])
	) as Record<SortKey, { href: string; dir?: 'asc' | 'desc' }>;

	// one removable chip per active filter, in canonical order
	const active: (keyof ItemQueryFilters)[] = [
		'q',
		'location',
		'category',
		'tag',
		'status',
		'kits',
		'attention'
	];
	const f = query.filters;
	const chips = active
		.filter((k) => (k === 'kits' ? f.kits : !!f[k]))
		.map((k) => ({
			filter: k,
			value: k === 'kits' ? '' : String(f[k]),
			href: href(withQuery(query, { drop: k }))
		}));
	const qs = toQueryString(query);

	return {
		query,
		items: rows.map((r) => ({ ...r, updated_on: dateOfTimestamp(r.updated_at, access.timezone) })),
		capped,
		limit: PAGE_LIMIT,
		/** canonical query: what "Save view" stores, and how the shell marks the matching view */
		viewQuery: qs,
		today: todayIn(access.timezone, svc.now()),
		soonDays: coll.digest_days,
		sortLinks,
		chips,
		clearHref: href({ filters: { q: '', kits: false }, sort: query.sort }),
		exportHref: `${path}/export.csv${qs ? `?${qs}` : ''}`,
		photos: Object.fromEntries(
			await primaryPhotos(
				svc,
				access,
				rows.map((i) => i.id)
			)
		),
		tree: await locationTree(svc, access),
		categories: await listTaxonomy(svc, access, 'category'),
		tags: await listTaxonomy(svc, access, 'tag')
	};
};

export const actions: Actions = {
	/** "Save view": the posted query (normalised by the service) under the person's title. */
	saveView: async (event) => {
		const access = await collectionAccess(event);
		const fd = await event.request.formData();
		const input = { name: field(fd, 'name'), query: field(fd, 'query') };
		const r = await act(() => createView(event.locals.app.svc, access, input), input);
		return r.ok ? { viewSaved: r.value.id } : r.failure;
	}
};
