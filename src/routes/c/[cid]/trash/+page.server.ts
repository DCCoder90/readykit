import {
	listTrash,
	purgeFromTrash,
	restoreFromTrash,
	TRASH_TYPES,
	type TrashType
} from '#lib/server/services/trash.ts';
import { act, collectionAccess, formObject } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	return { entries: await listTrash(event.locals.app.svc, access) };
};

async function target(event: { request: Request }) {
	const v = formObject(await event.request.formData());
	const type = String(v.type) as TrashType;
	return { type: TRASH_TYPES.includes(type) ? type : ('item' as TrashType), id: String(v.id) };
}

export const actions: Actions = {
	restore: async (event) => {
		const access = await collectionAccess(event);
		const t = await target(event);
		const r = await act(() => restoreFromTrash(event.locals.app.svc, access, t.type, t.id));
		return r.ok ? { ok: true } : r.failure;
	},
	purge: async (event) => {
		const access = await collectionAccess(event);
		const t = await target(event);
		const r = await act(() => purgeFromTrash(event.locals.app.svc, access, t.type, t.id));
		return r.ok ? { ok: true } : r.failure;
	}
};
