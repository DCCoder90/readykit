import { redirect } from '@sveltejs/kit';
import { createItem } from '#lib/server/services/items.ts';
import { addBarcode } from '#lib/server/services/barcodes.ts';
import { tx } from '#lib/server/services/context.ts';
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
			tracking: p.get('tracking') ?? 'simple',
			notes: p.get('notes') ?? '',
			size_amount: p.get('size_amount') ?? '',
			size_unit: p.get('size_unit') ?? ''
		},
		barcode: p.get('barcode') ?? ''
	};
};

export const actions: Actions = {
	default: async (event) => {
		const access = await collectionAccess(event);
		const values = formObject(await event.request.formData());
		const svc = event.locals.app.svc;
		const barcode = typeof values.barcode === 'string' ? values.barcode.trim() : '';
		// the item and its scanned barcode are saved together, or not at all
		const r = await act(
			() =>
				tx(svc, async (s) => {
					const item = await createItem(s, access, values);
					if (barcode) await addBarcode(s, access, item.id, { code: barcode });
					return item;
				}),
			values
		);
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/items/${r.value.id}`);
	}
};
