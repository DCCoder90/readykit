import { addShopping, listShopping, setShoppingStatus } from '#lib/server/services/shopping.ts';
import { act, collectionAccess, field, formObject } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const all = await listShopping(svc, access, {});
	return {
		open: all
			.filter((r) => r.status === 'open')
			.sort((a, b) => a.created_at.localeCompare(b.created_at)),
		done: all.filter((r) => r.status !== 'open').slice(0, 30)
	};
};

export const actions: Actions = {
	add: async (event) => {
		const access = await collectionAccess(event);
		const values = formObject(await event.request.formData());
		const r = await act(() => addShopping(event.locals.app.svc, access, values), values);
		return r.ok ? { ok: true } : r.failure;
	},
	status: async (event) => {
		const access = await collectionAccess(event);
		const fd = await event.request.formData();
		const r = await act(() =>
			setShoppingStatus(event.locals.app.svc, access, field(fd, 'id'), field(fd, 'status'))
		);
		return r.ok ? { ok: true } : r.failure;
	}
};
