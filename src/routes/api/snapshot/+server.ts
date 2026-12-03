import { json } from '@sveltejs/kit';
import { buildSnapshot } from '#lib/server/services/snapshot.ts';
import type { RequestHandler } from './$types';

/** The signed-in user's read-only offline snapshot (session cookie only; not part of /api/v1). */
export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.user)
		return json(
			{ error: 'unauthorized' },
			{ status: 401, headers: { 'cache-control': 'no-store' } }
		);
	const snapshot = await buildSnapshot(locals.app.svc, locals.user);
	return json(snapshot, { headers: { 'cache-control': 'no-store, private' } });
};
