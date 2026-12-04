import { api, jsonBody } from '#lib/server/api.ts';
import { useItem } from '#lib/server/services/usage.ts';
import type { RequestEvent, RequestHandler } from './$types';

/** Record a Use. Batched items need `lines: [{ batch_id, quantity }]`; simple items `quantity`. */
export const POST: RequestHandler = api<RequestEvent>(
	async (event, access) => ({
		usage: await useItem(
			event.locals.app.svc,
			access,
			event.params.id,
			await jsonBody(event.request)
		)
	}),
	201
);
