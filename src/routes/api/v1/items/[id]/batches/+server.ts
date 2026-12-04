import { api, jsonBody } from '#lib/server/api.ts';
import { addBatch } from '#lib/server/services/batches.ts';
import type { RequestEvent, RequestHandler } from './$types';

/** Add a batch to a batched item. */
export const POST: RequestHandler = api<RequestEvent>(
	async (event, access) => ({
		batch: await addBatch(
			event.locals.app.svc,
			access,
			event.params.id,
			await jsonBody(event.request)
		)
	}),
	201
);
