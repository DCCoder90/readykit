import { json } from '@sveltejs/kit';
import { sql } from 'kysely';
import { getApp } from '#lib/server/app.ts';
import type { RequestHandler } from './$types';

/** Liveness/readiness probe: checks the database answers. */
export const GET: RequestHandler = async () => {
	const app = await getApp();
	await sql`select 1`.execute(app.database.db);
	return json({ status: 'ok', db: app.database.dialect });
};
