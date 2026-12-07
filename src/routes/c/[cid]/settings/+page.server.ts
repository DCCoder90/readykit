import { error } from '@sveltejs/kit';
import { backgroundAppUrl } from '#lib/server/config.ts';
import {
	addMember,
	listMembers,
	removeMember,
	setMemberRole,
	updateCollection
} from '#lib/server/services/collections.ts';
import {
	createNotifier,
	deleteNotifier,
	listNotifiers,
	setNotifierEnabled,
	testNotifier
} from '#lib/server/services/notifiers.ts';
import { act, collectionAccess, formObject } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';
import { timeZoneOptions } from '#lib/dates.ts';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	if (access.role !== 'owner') error(403, { message: 'forbidden', code: 'forbidden' });
	return {
		members: await listMembers(event.locals.app.svc, access),
		notifiers: await listNotifiers(event.locals.app.svc, access),
		timezones: timeZoneOptions(),
		appUrlMissing: !event.locals.app.config.appUrl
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
	addNotifier: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(() => createNotifier(event.locals.app.svc, access, v), {
			...v,
			secret: '',
			token: ''
		});
		return r.ok ? { ok: true, notifierAdded: true } : r.failure;
	},
	toggleNotifier: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(() =>
			setNotifierEnabled(event.locals.app.svc, access, String(v.id), v.enabled === '1')
		);
		return r.ok ? { ok: true } : r.failure;
	},
	testNotifier: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const { svc, config } = event.locals.app;
		const r = await act(() =>
			// same links as the real digest, so a missing APP_URL shows up in the test
			testNotifier(svc, access, String(v.id), backgroundAppUrl(config))
		);
		return r.ok ? { ok: true, tested: { id: String(v.id), ...r.value } } : r.failure;
	},
	deleteNotifier: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(() => deleteNotifier(event.locals.app.svc, access, String(v.id)));
		return r.ok ? { ok: true } : r.failure;
	},
	removeMember: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(() => removeMember(event.locals.app.svc, access, String(v.membership_id)));
		return r.ok ? { ok: true } : r.failure;
	}
};
