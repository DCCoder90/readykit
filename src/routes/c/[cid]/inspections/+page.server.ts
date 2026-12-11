import { dashboard } from '#lib/server/services/dashboard.ts';
import { inspectionCursor, listCollectionInspections } from '#lib/server/services/inspections.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { PageServerLoad } from './$types';

/** Look-ahead wide enough to list every scheduled point (the dashboard shows only the window). */
const ALL_DAYS = 365 * 100;
const PAGE = 100;

/**
 * Two views: `?tab=past` lists recorded inspections across the collection, newest first, paged by
 * `?before=`; otherwise every scheduled inspection point, soonest first, and the items waiting for
 * a first test.
 */
export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	if (event.url.searchParams.get('tab') === 'past') {
		const before = event.url.searchParams.get('before') ?? undefined;
		const past = await listCollectionInspections(svc, access, { before, limit: PAGE });
		return {
			tab: 'past' as const,
			past,
			next: past.length === PAGE ? inspectionCursor(past[past.length - 1]) : null
		};
	}
	const d = await dashboard(svc, access, { soonDays: ALL_DAYS });
	return {
		tab: 'scheduled' as const,
		today: d.today,
		points: [...d.overdue, ...d.dueSoon],
		needsFirstTest: d.needsFirstTest
	};
};
