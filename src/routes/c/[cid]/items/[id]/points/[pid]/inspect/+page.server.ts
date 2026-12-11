import { error, redirect } from '@sveltejs/kit';
import { getPoint, recordInspection } from '#lib/server/services/inspections.ts';
import { getItem, quantityOf } from '#lib/server/services/items.ts';
import { canWrite } from '#lib/server/services/context.ts';
import { todayIn } from '#lib/server/services/time.ts';
import { act, collectionAccess, formObject, guard } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	if (!canWrite(access)) error(403, { message: 'forbidden', code: 'forbidden' });
	const svc = event.locals.app.svc;
	const point = await guard(() => getPoint(svc, access, event.params.pid));
	const item = await getItem(svc, access, point.item_id);
	return {
		point,
		item,
		qty: await quantityOf(svc, item),
		today: todayIn(access.timezone, svc.now())
	};
};

export const actions: Actions = {
	default: async (event) => {
		const access = await collectionAccess(event);
		const values = formObject(await event.request.formData());
		const r = await act(
			() => recordInspection(event.locals.app.svc, access, event.params.pid, values),
			values
		);
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/inspections/${r.value.inspection.id}?saved=1`);
	}
};
