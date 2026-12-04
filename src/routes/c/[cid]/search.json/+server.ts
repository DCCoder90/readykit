import { json } from '@sveltejs/kit';
import { PALETTE_MAX_Q, quickSearch } from '#lib/server/services/palette.ts';
import { collectionAccess, guard } from '#lib/server/web.ts';
import type { RequestHandler } from './$types';

/**
 * The command palette's quick search (session auth, like the CSV export). Not part of the REST
 * API (`/api/v1`): the result shape follows the palette's needs and may change with it (D-99).
 */
export const GET: RequestHandler = async (event) => {
	const access = await collectionAccess(event);
	const q = (event.url.searchParams.get('q') ?? '').slice(0, PALETTE_MAX_Q);
	const hits = await guard(() => quickSearch(event.locals.app.svc, access, q));
	return json(
		{ q, hits },
		{ headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } }
	);
};
