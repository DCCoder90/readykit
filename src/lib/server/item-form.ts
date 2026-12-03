/** Option lists for the item form. */
import type { Access, Svc } from './services/context.ts';
import { locationTree } from './services/locations.ts';
import { listTaxonomy } from './services/taxonomy.ts';
import { listItems } from './services/items.ts';
import { UNIT_CODES } from './services/units.ts';

export async function itemFormOptions(svc: Svc, access: Access) {
	const templates = await svc.db
		.selectFrom('kit_templates')
		.select(['id', 'name'])
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.orderBy('name')
		.execute();
	return {
		tree: await locationTree(svc, access),
		categories: await listTaxonomy(svc, access, 'category'),
		tags: await listTaxonomy(svc, access, 'tag'),
		kits: (await listItems(svc, access, { kitsOnly: true })).map((k) => ({
			id: k.id,
			name: k.name
		})),
		templates,
		units: UNIT_CODES
	};
}
