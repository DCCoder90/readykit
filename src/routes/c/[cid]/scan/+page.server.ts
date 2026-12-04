import { redirect } from '@sveltejs/kit';
import { addBarcode, barcodeCode, findByCode } from '#lib/server/services/barcodes.ts';
import { listItems } from '#lib/server/services/items.ts';
import { getSettings } from '#lib/server/services/instance.ts';
import { lookupProduct, type ProductHint } from '#lib/server/services/openfoodfacts.ts';
import { canWrite } from '#lib/server/services/context.ts';
import { act, collectionAccess, formObject } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

/** readykit's own location labels: a scanned label opens the location. */
const LABEL = /\/l\/([a-z0-9]{6,32})$/;

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const { svc, config } = event.locals.app;
	const raw = event.url.searchParams.get('code');
	const parsed = raw === null ? null : barcodeCode.safeParse(raw);
	if (!parsed?.success) return { code: null, invalid: raw !== null && raw.trim() !== '' };
	const code = parsed.data;
	const label = LABEL.exec(code);
	if (label) redirect(303, `/l/${label[1]}`);
	const base = `/c/${access.collectionId}`;
	const matches = await findByCode(svc, access, code);
	if (matches.length === 1)
		redirect(303, `${base}/items/${matches[0].id}?scanned=${encodeURIComponent(code)}`);
	const offEnabled = (await getSettings(svc.db)).open_food_facts;
	let hint: ProductHint | null = null;
	if (!matches.length && offEnabled) hint = await lookupProduct(code, config.openFoodFactsUrl);
	const create = new URLSearchParams({ barcode: code });
	if (hint?.name) create.set('name', hint.name);
	if (hint?.brand) create.set('notes', hint.brand);
	if (hint?.size_amount != null && hint.size_unit) {
		create.set('size_amount', String(hint.size_amount));
		create.set('size_unit', hint.size_unit);
	}
	return {
		code,
		invalid: false,
		matches,
		hint,
		offEnabled,
		canWrite: canWrite(access),
		createUrl: `${base}/items/new?${create.toString()}`,
		// for "add this code to an item you already have"
		items: matches.length || !canWrite(access) ? [] : await listItems(svc, access, { limit: 1000 })
	};
};

export const actions: Actions = {
	attach: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(
			() => addBarcode(event.locals.app.svc, access, String(v.item_id), { code: v.code }),
			v
		);
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/items/${String(v.item_id)}`);
	}
};
