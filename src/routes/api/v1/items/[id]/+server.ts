import { api } from '#lib/server/api.ts';
import { getItemDetail } from '#lib/server/services/items.ts';
import { listBatches } from '#lib/server/services/batches.ts';
import { listPoints } from '#lib/server/services/inspections.ts';
import { kitStatus } from '#lib/server/services/kits.ts';
import type { RequestEvent, RequestHandler } from './$types';

/** One item with tags, location path, batches, inspection points and (for kits) the kit status. */
export const GET: RequestHandler = api<RequestEvent>(async (event, access) => {
	const svc = event.locals.app.svc;
	const id = event.params.id;
	const detail = await getItemDetail(svc, access, id);
	return {
		...detail,
		batches: await listBatches(svc, access, id),
		points: await listPoints(svc, access, id),
		kit_status: detail.item.is_kit ? await kitStatus(svc, access, id) : null
	};
});
