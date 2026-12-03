import { redirect } from '@sveltejs/kit';
import { createItem } from '#lib/server/services/items.ts';
import { act, collectionAccess, formObject } from '#lib/server/web.ts';
import { itemFormOptions } from '#lib/server/item-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const p = event.url.searchParams;
	return {
		options: await itemFormOptions(event.locals.app.svc, access),
		initial: {
			location_id: p.get('location') ?? '',
			parent_item_id: p.get('kit') ?? '',
			name: p.get('name') ?? '',
			tracking: p.get('tracking') ?? 'simple'
		}
	};
};

export const actions: Actions = {
	default: async (event) => {
		const access = await collectionAccess(event);
		const values = formObject(await event.request.formData());
		const r = await act(() => createItem(event.locals.app.svc, access, values), values);
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/items/${r.value.id}`);
	}
};
