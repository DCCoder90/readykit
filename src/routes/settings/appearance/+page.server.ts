import { fail } from '@sveltejs/kit';
import {
	cleanNav,
	LANDING_DEFAULT,
	landingChoices,
	moveNav,
	navVisible,
	NAV_ITEMS,
	orderedIds,
	type NavContext
} from '#lib/nav.ts';
import { THEMES } from '#lib/prefs.ts';
import { updatePrefs } from '#lib/server/services/prefs.ts';
import { shellData } from '#lib/server/shell.ts';
import { act, field, requireUser } from '#lib/server/web.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

export const load: PageServerLoad = (event) => ({ prefs: requireUser(event).prefs });

/** The navigation context the form was shown in (the shell's current collection). */
async function navContext(event: RequestEvent): Promise<NavContext> {
	const s = await shellData(event);
	return {
		collectionId: s.collection?.id ?? null,
		role: s.role,
		isAdmin: s.user.is_instance_admin
	};
}

export const actions: Actions = {
	save: async (event) => {
		const user = requireUser(event);
		const fd = await event.request.formData();
		const accent = field(fd, 'accent');
		const patch = {
			theme: field(fd, 'theme'),
			density: field(fd, 'density'),
			accent: accent === 'custom' ? field(fd, 'custom_accent') : accent
		};
		const r = await act(() => updatePrefs(event.locals.app.svc, user.id, patch), patch);
		return r.ok ? { applied: true } : r.failure;
	},

	/** The top bar's light/dark toggle (posted from any page). */
	theme: async (event) => {
		const user = requireUser(event);
		const theme = field(await event.request.formData(), 'theme');
		if (!(THEMES as readonly string[]).includes(theme)) return fail(400, { error: 'validation' });
		const r = await act(() => updatePrefs(event.locals.app.svc, user.id, { theme }));
		return r.ok ? { themed: true } : r.failure;
	},

	/** Pinned / hidden checkboxes, the landing page, and (optionally) one up/down move. */
	nav: async (event) => {
		const user = requireUser(event);
		const fd = await event.request.formData();
		const ctx = await navContext(event);
		const current = user.prefs.nav;
		// entries not shown in this context (e.g. another collection's role) keep their state
		const shown = new Set(NAV_ITEMS.filter((i) => navVisible(i, ctx)).map((i) => i.id));
		const keep = (ids: string[]) => ids.filter((id) => !shown.has(id));
		const picked = (key: string) =>
			fd.getAll(key).filter((v): v is string => typeof v === 'string');

		let order = orderedIds(current.order);
		const [moveId, dir] = field(fd, 'move').split(':');
		if (moveId && (dir === 'up' || dir === 'down')) order = moveNav(ctx, order, moveId, dir);

		let landing = user.prefs.landing;
		if (fd.has('landing')) {
			landing = field(fd, 'landing');
			if (landing !== LANDING_DEFAULT && !landingChoices(ctx).some((i) => i.id === landing))
				return fail(400, { error: 'validation' });
		}
		const nav = cleanNav({
			order,
			pinned: [...keep(current.pinned), ...picked('pinned')],
			hidden: [...keep(current.hidden), ...picked('hidden')]
		});
		const r = await act(() => updatePrefs(event.locals.app.svc, user.id, { nav, landing }));
		return r.ok ? { navApplied: true } : r.failure;
	}
};
