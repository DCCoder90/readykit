import { getInspection, getPoint } from '#lib/server/services/inspections.ts';
import { getItem } from '#lib/server/services/items.ts';
import { listAttachments } from '#lib/server/services/attachments.ts';
import { todayIn } from '#lib/server/services/time.ts';
import { collectionAccess, guard } from '#lib/server/web.ts';
import { attachmentActions } from '#lib/server/actions.ts';
import type { Actions, PageServerLoad } from './$types';

/** Confirmation after recording an inspection: the new next due, plus photos of this inspection. */
export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const inspection = await guard(() => getInspection(svc, access, event.params.iid));
	return {
		inspection,
		point: await guard(() => getPoint(svc, access, inspection.point_id)),
		item: await getItem(svc, access, inspection.item_id),
		attachments: await listAttachments(svc, access, 'inspection', inspection.id),
		today: todayIn(access.timezone, svc.now())
	};
};

export const actions: Actions = { ...attachmentActions };
