import { error, redirect } from '@sveltejs/kit';
import { inspectItem, isGeneralPoint, listPoints } from '#lib/server/services/inspections.ts';
import { getItem, quantityOf } from '#lib/server/services/items.ts';
import { canWrite } from '#lib/server/services/context.ts';
import { todayIn } from '#lib/server/services/time.ts';
import { act, collectionAccess, formObject, guard } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

/** Inspect an item at any time (D-106): one of its checks, or a general check without a schedule. */
export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	if (!canWrite(access)) error(403, { message: 'forbidden', code: 'forbidden' });
	const svc = event.locals.app.svc;
	const item = await guard(() => getItem(svc, access, event.params.id));
	return {
		item,
		// the general check's own point is offered as "General check", not twice
		points: (await listPoints(svc, access, item.id)).filter((p) => !isGeneralPoint(p)),
		qty: await quantityOf(svc, item),
		today: todayIn(access.timezone, svc.now())
	};
};

export const actions: Actions = {
	default: async (event) => {
		const access = await collectionAccess(event);
		const values = formObject(await event.request.formData());
		const point = typeof values.point === 'string' ? values.point : '';
		const r = await act(
			() => inspectItem(event.locals.app.svc, access, event.params.id, point, values),
			values
		);
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/inspections/${r.value.inspection.id}?saved=1`);
	}
};
