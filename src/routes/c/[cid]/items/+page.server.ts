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
import { bulkMoveItems, bulkTagItems, listItems } from '#lib/server/services/items.ts';
import { canWrite } from '#lib/server/services/context.ts';
import { newTagValue, splitTagText } from '#lib/tags.ts';
import { act, collectionAccess, field, formObject } from '#lib/server/web.ts';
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
	// (one chip per tag of the tag filter, each removing only that tag)
	const active: (keyof ItemQueryFilters)[] = [
		'q',
		'location',
		'category',
		'tags',
		'status',
		'consumable',
		'kits',
		'attention'
	];
	const f = query.filters;
	const chips = active.flatMap(
		(k): { filter: keyof ItemQueryFilters; value: string; href: string }[] => {
			if (k === 'tags')
				return (f.tags ?? []).map((t) => ({
					filter: k,
					value: t,
					href: href(withQuery(query, { dropTag: t }))
				}));
			if (k === 'kits' ? !f.kits : !f[k]) return [];
			return [
				{
					filter: k,
					value: k === 'kits' ? '' : String(f[k]),
					href: href(withQuery(query, { drop: k }))
				}
			];
		}
	);
	const qs = toQueryString(query);
	const tagsByItem = async (ids: string[]) => {
		const out: Record<string, string[]> = {};
		for (let i = 0; i < ids.length; i += 500) {
			const chunk = ids.slice(i, i + 500);
			if (!chunk.length) continue;
			for (const r of await svc.db
				.selectFrom('item_tags')
				.select(['item_id', 'tag_id'])
				.where('item_id', 'in', chunk)
				.execute())
				(out[r.item_id] ??= []).push(r.tag_id);
		}
		return out;
	};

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
		tags: await listTaxonomy(svc, access, 'tag'),
		/** tag ids per listed item (offered by "Remove tags" for the selected items) */
		itemTags: canWrite(access) ? await tagsByItem(rows.map((r) => r.id)) : {},
		/** kits offered by "Move to" */
		kits: canWrite(access)
			? (await listItems(svc, access, { kitsOnly: true })).map((k) => ({ id: k.id, name: k.name }))
			: []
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
	},
	/**
	 * Bulk tags: add and remove tags on the selected items (posted with the list's query). The
	 * fields avoid `item`/`remove`, which would shadow the form element's own methods.
	 */
	bulkTags: async (event) => {
		const access = await collectionAccess(event);
		const fd = await event.request.formData();
		const values = formObject(fd, ['item_id', 'add_tag', 'drop_tag']);
		// text typed into "Add tags" but not yet turned into a chip counts too
		const typed = splitTagText(field(fd, 'add_tag_text')).map(newTagValue);
		const input = {
			itemIds: values.item_id,
			add: [...(values.add_tag as string[]), ...typed],
			remove: values.drop_tag
		};
		const r = await act(() => bulkTagItems(event.locals.app.svc, access, input));
		return r.ok ? { bulkChanged: r.value.changed } : r.failure;
	},
	/** Bulk move (D-110): the selected items to one location, or into a kit (`kit:<id>`). */
	bulkMove: async (event) => {
		const access = await collectionAccess(event);
		const fd = await event.request.formData();
		const values = formObject(fd, ['item_id']);
		const input = { itemIds: values.item_id, target: field(fd, 'target') };
		const r = await act(() => bulkMoveItems(event.locals.app.svc, access, input));
		return r.ok ? { bulkMoved: r.value.moved } : r.failure;
	}
};
