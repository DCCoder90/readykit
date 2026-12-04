import { dashboard } from '#lib/server/services/dashboard.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { PageServerLoad } from './$types';

/** Look-ahead wide enough to list every scheduled point (the dashboard shows only the window). */
const ALL_DAYS = 365 * 100;

/** Every scheduled inspection point, soonest first, and the items waiting for a first test. */
export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const d = await dashboard(event.locals.app.svc, access, { soonDays: ALL_DAYS });
	return {
		today: d.today,
		points: [...d.overdue, ...d.dueSoon],
		needsFirstTest: d.needsFirstTest
	};
};
