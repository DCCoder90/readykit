import { api, jsonBody } from '#lib/server/api.ts';
import { setRestock } from '#lib/server/services/items.ts';
import type { RequestEvent, RequestHandler } from './$types';

/** Flag or clear "needs restocking": `{ restock_flag: true, restock_reason?: "…" }`. */
export const POST: RequestHandler = api<RequestEvent>(async (event, access) => ({
	item: await setRestock(
		event.locals.app.svc,
		access,
		event.params.id,
		await jsonBody(event.request)
	)
}));
