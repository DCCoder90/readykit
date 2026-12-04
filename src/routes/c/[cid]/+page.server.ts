import { moveWidget, resolveWidgets, statsFor, toPrefs } from '#lib/dashboard/widgets.ts';
import { dashboard } from '#lib/server/services/dashboard.ts';
import { collectionStats, STATS_DAYS, type StatsDays } from '#lib/server/services/metrics.ts';
import { updatePrefs } from '#lib/server/services/prefs.ts';
import { act, collectionAccess, field, guard, requireUser } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

/** The usage period from `?days=` (30, 90 or 365; anything else is 30). */
function periodOf(url: URL): StatsDays {
	const n = Number(url.searchParams.get('days'));
	return (STATS_DAYS as readonly number[]).includes(n) ? (n as StatsDays) : 30;
}

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const user = requireUser(event);
	const svc = event.locals.app.svc;
	const widgets = resolveWidgets(user.prefs.dashboard.widgets);
	const include = statsFor(widgets);
	const days = periodOf(event.url);
	const dash = await dashboard(svc, access);
	// only the sections the visible charts and tiles need
	const stats = include.length
		? await guard(() => collectionStats(svc, access, { days, include }))
		: null;
	return { dash, widgets, days, stats };
};

export const actions: Actions = {
	/** Customize: the Show checkboxes, plus (optionally) one up/down move. */
	layout: async (event) => {
		await collectionAccess(event);
		const user = requireUser(event);
		const fd = await event.request.formData();
		const shown = new Set(fd.getAll('show'));
		let list = resolveWidgets(user.prefs.dashboard.widgets).map((w) => ({
			...w,
			hidden: !shown.has(w.id)
		}));
		const [id, dir] = field(fd, 'move').split(':');
		if (id && (dir === 'up' || dir === 'down')) list = moveWidget(list, id, dir);
		const r = await act(() =>
			updatePrefs(event.locals.app.svc, user.id, { dashboard: { widgets: toPrefs(list) } })
		);
		if (!r.ok) return r.failure;
		user.prefs = r.value; // the page reloads in this request without JS
		return { layoutApplied: true };
	}
};
