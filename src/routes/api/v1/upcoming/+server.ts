import { api } from '#lib/server/api.ts';
import { dashboard } from '#lib/server/services/dashboard.ts';
import type { RequestHandler } from './$types';

/** What needs attention: overdue / due soon, expiring, rotate soon, restock, kits, first tests. */
export const GET: RequestHandler = api(async (event, access) => {
	const d = await dashboard(event.locals.app.svc, access);
	return {
		today: d.today,
		soon_days: d.soonDays,
		overdue: d.overdue,
		due_soon: d.dueSoon,
		expiring: d.expiring,
		rotate_soon: d.rotateSoon,
		restock: d.restock,
		needs_first_test: d.needsFirstTest,
		kits: d.kits
	};
});
