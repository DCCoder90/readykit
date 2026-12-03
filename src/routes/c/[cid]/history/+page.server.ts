import { listHistory } from '#lib/server/services/history.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const before = event.url.searchParams.get('before') ?? undefined;
	const entries = await listHistory(event.locals.app.svc, access, { limit: 100, before });
	return { entries, next: entries.length === 100 ? entries[entries.length - 1].at : null };
};
