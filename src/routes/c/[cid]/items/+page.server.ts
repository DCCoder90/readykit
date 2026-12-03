import { listItems, type ItemFilters } from '#lib/server/services/items.ts';
import { locationTree } from '#lib/server/services/locations.ts';
import { listTaxonomy } from '#lib/server/services/taxonomy.ts';
import { primaryPhotos } from '#lib/server/services/attachments.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { PageServerLoad } from './$types';

/** Search / browse with filters. */
export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const p = event.url.searchParams;
	const s = p.get('status');
	const status: ItemFilters['status'] =
		s === 'active' || s === 'on_order' || s === 'retired' ? s : undefined;
	const filters: ItemFilters & { q: string } = {
		q: p.get('q') ?? '',
		locationId: p.get('location') || undefined,
		subtree: true,
		categoryId: p.get('category') || undefined,
		tagId: p.get('tag') || undefined,
		status,
		kitsOnly: p.get('kits') === '1'
	};
	const items = await listItems(svc, access, filters);
	return {
		filters,
		items,
		photos: Object.fromEntries(
			await primaryPhotos(
				svc,
				access,
				items.map((i) => i.id)
			)
		),
		tree: await locationTree(svc, access),
		categories: await listTaxonomy(svc, access, 'category'),
		tags: await listTaxonomy(svc, access, 'tag')
	};
};
