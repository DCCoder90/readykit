import { redirect } from '@sveltejs/kit';
import { deleteItem, getItemDetail, listItems } from '#lib/server/services/items.ts';
import { addBatch, deleteBatch, listBatches, updateBatch } from '#lib/server/services/batches.ts';
import { listAttachments } from '#lib/server/services/attachments.ts';
import { listHistory } from '#lib/server/services/history.ts';
import { createPoint, listPoints } from '#lib/server/services/inspections.ts';
import { todayIn } from '#lib/server/services/time.ts';
import { kitStatus, setKitMinimums, templateFromKit } from '#lib/server/services/kits.ts';
import { listUsage } from '#lib/server/services/usage.ts';
import { itemAmount, toSystem } from '#lib/server/services/units.ts';
import { act, collectionAccess, formObject, guard } from '#lib/server/web.ts';
import { attachmentActions } from '#lib/server/actions.ts';
import { addBarcode, listBarcodes, removeBarcode } from '#lib/server/services/barcodes.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const id = event.params.id;
	const detail = await guard(() => getItemDetail(svc, access, id));
	const item = detail.item;
	const batches = item.tracking === 'batched' ? await listBatches(svc, access, id) : [];
	const amount = itemAmount({ ...item, quantity: detail.qty });
	const batchAttachments: Record<string, Awaited<ReturnType<typeof listAttachments>>> = {};
	for (const b of batches)
		batchAttachments[b.id] = await listAttachments(svc, access, 'batch', b.id);
	return {
		...detail,
		batches,
		batchAttachments,
		size:
			item.size_amount !== null && item.size_unit
				? toSystem(item.size_amount, item.size_unit, access.unitSystem)
				: null,
		total: amount ? toSystem(amount.amount, amount.unit, access.unitSystem) : null,
		contents: item.is_kit ? await listItems(svc, access, { parentItemId: id }) : [],
		attachments: await listAttachments(svc, access, 'item', id),
		history: await listHistory(svc, access, { entityId: id, limit: 50 }),
		points: await listPoints(svc, access, id),
		kit: item.is_kit ? await kitStatus(svc, access, id) : null,
		usage: await listUsage(svc, access, id, 10),
		barcodes: await listBarcodes(svc, access, id),
		scanned: event.url.searchParams.get('scanned'),
		used: event.url.searchParams.has('used'),
		today: todayIn(access.timezone, svc.now())
	};
};

const v = async (event: { request: Request }) => formObject(await event.request.formData());

export const actions: Actions = {
	...attachmentActions,
	delete: async (event) => {
		const access = await collectionAccess(event);
		const r = await act(() => deleteItem(event.locals.app.svc, access, event.params.id));
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/items`);
	},
	addPoint: async (event) => {
		const access = await collectionAccess(event);
		const values = await v(event);
		const r = await act(
			() => createPoint(event.locals.app.svc, access, event.params.id, values),
			values
		);
		return r.ok ? { ok: true } : r.failure;
	},
	addBatch: async (event) => {
		const access = await collectionAccess(event);
		const values = await v(event);
		const r = await act(
			() => addBatch(event.locals.app.svc, access, event.params.id, values),
			values
		);
		return r.ok ? { ok: true } : r.failure;
	},
	updateBatch: async (event) => {
		const access = await collectionAccess(event);
		const values = await v(event);
		const r = await act(
			() => updateBatch(event.locals.app.svc, access, String(values.batch_id), values),
			values
		);
		return r.ok ? { ok: true } : r.failure;
	},
	addBarcode: async (event) => {
		const access = await collectionAccess(event);
		const values = await v(event);
		const r = await act(
			() => addBarcode(event.locals.app.svc, access, event.params.id, values),
			values
		);
		return r.ok ? { ok: true } : r.failure;
	},
	removeBarcode: async (event) => {
		const access = await collectionAccess(event);
		const values = await v(event);
		const r = await act(() =>
			removeBarcode(event.locals.app.svc, access, String(values.barcode_id))
		);
		return r.ok ? { ok: true } : r.failure;
	},
	setMinimums: async (event) => {
		const access = await collectionAccess(event);
		const values = await v(event);
		const r = await act(() =>
			setKitMinimums(event.locals.app.svc, access, event.params.id, {
				replace: values.replace === 'on'
			})
		);
		return r.ok ? { minimumsSet: r.value.changed } : r.failure;
	},
	saveTemplate: async (event) => {
		const access = await collectionAccess(event);
		const values = await v(event);
		const r = await act(
			() => templateFromKit(event.locals.app.svc, access, event.params.id, values.name),
			values
		);
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/templates/${r.value.id}`);
	},
	deleteBatch: async (event) => {
		const access = await collectionAccess(event);
		const values = await v(event);
		const r = await act(() => deleteBatch(event.locals.app.svc, access, String(values.batch_id)));
		return r.ok ? { ok: true } : r.failure;
	}
};
