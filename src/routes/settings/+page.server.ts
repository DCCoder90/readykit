import { fail } from '@sveltejs/kit';
import { listCollectionsForUser } from '#lib/server/services/collections.ts';
import { loadAccess } from '#lib/server/services/context.ts';
import {
	calendarTokenInfo,
	createToken,
	listTokens,
	resetCalendarToken,
	revokeCalendarToken,
	revokeToken
} from '#lib/server/services/tokens.ts';
import { act, field, formObject, requireUser } from '#lib/server/web.ts';
import { OIDC_PROVIDER_ID } from '#lib/server/auth/oidc.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

export const load: PageServerLoad = async (event) => {
	const me = requireUser(event);
	const svc = event.locals.app.svc;
	const collections = await Promise.all(
		(await listCollectionsForUser(svc, me.id)).map(async (c) => {
			const access = await loadAccess(svc, me.id, c.id);
			return {
				...c,
				tokens: await listTokens(svc, access),
				calendar: await calendarTokenInfo(svc, access)
			};
		})
	);
	const oidc = event.locals.app.config.oidc;
	const linked = oidc
		? !!(await svc.db
				.selectFrom('accounts')
				.select('id')
				.where('user_id', '=', me.id)
				.where('provider_id', '=', OIDC_PROVIDER_ID)
				.executeTakeFirst())
		: false;
	const ssoError = event.url.searchParams.get('error');
	return {
		me,
		collections,
		origin: event.locals.app.config.appUrl ?? event.url.origin,
		sso: oidc
			? {
					name: oidc.providerName,
					linked,
					justLinked: event.url.searchParams.has('linked'),
					error: ssoError
				}
			: null
	};
};

/** Access to a collection chosen in the form (not_found when the person is not a member). */
async function chosen(event: RequestEvent, fd: FormData) {
	const me = requireUser(event);
	return loadAccess(event.locals.app.svc, me.id, field(fd, 'collection_id'));
}

export const actions: Actions = {
	profile: async (event) => {
		const user = requireUser(event);
		const fd = await event.request.formData();
		const unit = fd.get('unit_system');
		const name = field(fd, 'name').trim();
		if ((unit !== 'metric' && unit !== 'imperial') || !name || name.length > 100)
			return fail(400, { error: 'validation' });
		await event.locals.app.svc.db
			.updateTable('users')
			.set({ unit_system: unit, name, updated_at: new Date().toISOString() })
			.where('id', '=', user.id)
			.execute();
		return { saved: true };
	},
	createToken: async (event) => {
		const fd = await event.request.formData();
		const r = await act(async () =>
			createToken(event.locals.app.svc, await chosen(event, fd), formObject(fd))
		);
		return r.ok ? { newToken: { token: r.value.token, name: r.value.view.name } } : r.failure;
	},
	revokeToken: async (event) => {
		const fd = await event.request.formData();
		const r = await act(async () =>
			revokeToken(event.locals.app.svc, await chosen(event, fd), field(fd, 'id'))
		);
		return r.ok ? { revoked: true } : r.failure;
	},
	resetCalendar: async (event) => {
		const fd = await event.request.formData();
		const r = await act(async () =>
			resetCalendarToken(event.locals.app.svc, await chosen(event, fd))
		);
		return r.ok
			? { calendar: { collection_id: field(fd, 'collection_id'), token: r.value } }
			: r.failure;
	},
	revokeCalendar: async (event) => {
		const fd = await event.request.formData();
		const r = await act(async () =>
			revokeCalendarToken(event.locals.app.svc, await chosen(event, fd))
		);
		return r.ok ? { revoked: true } : r.failure;
	}
};
