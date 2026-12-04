import { api } from '#lib/server/api.ts';
import type { RequestHandler } from './$types';

/** Who the token belongs to, which collection it opens, and its scope. */
export const GET: RequestHandler = api(async (event, access) => {
	const db = event.locals.app.svc.db;
	const user = await db
		.selectFrom('users')
		.select(['id', 'name'])
		.where('id', '=', access.userId)
		.executeTakeFirstOrThrow();
	const collection = await db
		.selectFrom('collections')
		.select(['id', 'name', 'timezone'])
		.where('id', '=', access.collectionId)
		.executeTakeFirstOrThrow();
	return { user, collection, role: access.role, scope: access.tokenScope };
});
