import { api } from '#lib/server/api.ts';
import { listShopping } from '#lib/server/services/shopping.ts';
import type { RequestHandler } from './$types';

const STATUSES = ['open', 'bought', 'dismissed'] as const;

/** The shopping list (`?status=open|bought|dismissed`, default all). */
export const GET: RequestHandler = api(async (event, access) => {
	const status = event.url.searchParams.get('status');
	return {
		shopping: await listShopping(event.locals.app.svc, access, {
			status: STATUSES.find((s) => s === status)
		})
	};
});
