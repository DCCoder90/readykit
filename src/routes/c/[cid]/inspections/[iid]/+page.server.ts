import { getInspectionDetail } from '#lib/server/services/inspections.ts';
import { listAttachments } from '#lib/server/services/attachments.ts';
import { collectionAccess, guard } from '#lib/server/web.ts';
import { attachmentActions } from '#lib/server/actions.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * One recorded inspection. Straight after recording it (`?saved=1`, the redirect target of the
 * inspect forms) the page is a confirmation with the new next due date and photo upload; opened
 * from a list or a history entry it shows the inspection in full.
 */
export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const detail = await guard(() => getInspectionDetail(svc, access, event.params.iid));
	return {
		...detail,
		saved: event.url.searchParams.get('saved') === '1',
		attachments: await listAttachments(svc, access, 'inspection', detail.inspection.id)
	};
};

export const actions: Actions = { ...attachmentActions };
