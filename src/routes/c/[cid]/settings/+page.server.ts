import { error } from '@sveltejs/kit';
import {
	addMember,
	listMembers,
	removeMember,
	setMemberRole,
	updateCollection
} from '#lib/server/services/collections.ts';
import { act, collectionAccess, formObject } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	if (access.role !== 'owner') error(403, { message: 'forbidden', code: 'forbidden' });
	return {
		members: await listMembers(event.locals.app.svc, access),
		timezones: Intl.supportedValuesOf('timeZone')
	};
};

export const actions: Actions = {
	update: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(() => updateCollection(event.locals.app.svc, access, v), v);
		return r.ok ? { ok: true, saved: true } : r.failure;
	},
	addMember: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(() => addMember(event.locals.app.svc, access, v), v);
		return r.ok ? { ok: true } : r.failure;
	},
	setRole: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(() =>
			setMemberRole(event.locals.app.svc, access, String(v.membership_id), v.role)
		);
		return r.ok ? { ok: true } : r.failure;
	},
	removeMember: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(() => removeMember(event.locals.app.svc, access, String(v.membership_id)));
		return r.ok ? { ok: true } : r.failure;
	}
};
