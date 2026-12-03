import { error, redirect } from '@sveltejs/kit';
import type { Access, Svc } from '#lib/server/services/context.ts';
import {
	deletePoint,
	getPoint,
	listInspections,
	updatePoint
} from '#lib/server/services/inspections.ts';
import { getItem } from '#lib/server/services/items.ts';
import { act, collectionAccess, formObject, guard } from '#lib/server/web.ts';
import { todayIn } from '#lib/server/services/time.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const point = await guard(() => getPoint(svc, access, event.params.pid));
	if (point.item_id !== event.params.id)
		redirect(303, `/c/${access.collectionId}/items/${point.item_id}/points/${point.id}`);
	const inspections = await listInspections(svc, access, point.id);
	const photos = inspections.length
		? await svc.db
				.selectFrom('attachments')
				.select(['id', 'owner_id', 'caption', 'filename', 'thumb_key'])
				.where('owner_type', '=', 'inspection')
				.where(
					'owner_id',
					'in',
					inspections.map((i) => i.id)
				)
				.where('deleted_at', 'is', null)
				.execute()
		: [];
	return {
		point,
		item: await getItem(svc, access, point.item_id),
		inspections,
		photos,
		today: todayIn(access.timezone, svc.now())
	};
};

/** The route's point, which must belong to the route's item. */
async function pointOfRoute(svc: Svc, access: Access, params: { id: string; pid: string }) {
	const point = await guard(() => getPoint(svc, access, params.pid));
	if (point.item_id !== params.id) error(404, { message: 'not_found', code: 'not_found' });
	return point;
}

export const actions: Actions = {
	update: async (event) => {
		const access = await collectionAccess(event);
		await pointOfRoute(event.locals.app.svc, access, event.params);
		const values = formObject(await event.request.formData());
		const r = await act(
			() => updatePoint(event.locals.app.svc, access, event.params.pid, values),
			values
		);
		return r.ok ? { ok: true, saved: true } : r.failure;
	},
	delete: async (event) => {
		const access = await collectionAccess(event);
		await pointOfRoute(event.locals.app.svc, access, event.params);
		const r = await act(() => deletePoint(event.locals.app.svc, access, event.params.pid));
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/items/${event.params.id}`);
	}
};
