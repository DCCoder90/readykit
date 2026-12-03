import { listItems } from '#lib/server/services/items.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const recent = await svc.db
		.selectFrom('items')
		.select(['id', 'name', 'updated_at'])
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.orderBy('updated_at', 'desc')
		.limit(8)
		.execute();
	const restock = (await listItems(svc, access)).filter((i) => i.restock_flag === 1);
	return { recent, restock };
};
