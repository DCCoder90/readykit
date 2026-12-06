import { error, redirect } from '@sveltejs/kit';
import { getItem, quantityOf } from '#lib/server/services/items.ts';
import { listBatches } from '#lib/server/services/batches.ts';
import { useItem } from '#lib/server/services/usage.ts';
import { canWrite } from '#lib/server/services/context.ts';
import { act, collectionAccess, field, guard } from '#lib/server/web.ts';
import { rows } from '#lib/server/forms.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	if (!canWrite(access)) error(403, { message: 'forbidden', code: 'forbidden' });
	const svc = event.locals.app.svc;
	const item = await guard(() => getItem(svc, access, event.params.id));
	if (!item.consumable) error(404, { message: 'not consumable', code: 'not_found' });
	const batches =
		item.tracking === 'batched'
			? (await listBatches(svc, access, item.id)).filter((b) => b.quantity > 0)
			: [];
	const r = event.url.searchParams.get('reason');
	return { item, batches, qty: await quantityOf(svc, item), reason: r ?? '' };
};

export const actions: Actions = {
	default: async (event) => {
		const access = await collectionAccess(event);
		const fd = await event.request.formData();
		const values = {
			reason: field(fd, 'reason'),
			note: field(fd, 'note'),
			quantity: field(fd, 'quantity'),
			add_to_shopping: field(fd, 'add_to_shopping'),
			lines: rows(fd, { batch_id: 'batch_id', quantity: 'batch_qty' })
		};
		const r = await act(
			() => useItem(event.locals.app.svc, access, event.params.id, values),
			values
		);
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/items/${event.params.id}?used=1`);
	}
};
