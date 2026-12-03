import { redirect } from '@sveltejs/kit';
import { getItem, updateItem } from '#lib/server/services/items.ts';
import { act, collectionAccess, formObject, guard } from '#lib/server/web.ts';
import { itemFormOptions } from '#lib/server/item-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const item = await guard(() => getItem(svc, access, event.params.id));
	const tags = (
		await svc.db.selectFrom('item_tags').select('tag_id').where('item_id', '=', item.id).execute()
	).map((t) => t.tag_id);
	return { item, values: { ...item, tags }, options: await itemFormOptions(svc, access) };
};

export const actions: Actions = {
	default: async (event) => {
		const access = await collectionAccess(event);
		const values = formObject(await event.request.formData());
		const r = await act(
			() => updateItem(event.locals.app.svc, access, event.params.id, values),
			values
		);
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/items/${event.params.id}`);
	}
};
