import { redirect } from '@sveltejs/kit';
import { listCollectionsForUser } from '#lib/server/services/collections.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies }) => {
	if (!locals.user) redirect(303, '/login');
	const collections = await listCollectionsForUser(locals.app.svc, locals.user.id);
	if (!collections.length) redirect(303, '/collections/new');
	const last = cookies.get('rk_collection');
	redirect(303, `/c/${collections.find((c) => c.id === last)?.id ?? collections[0].id}`);
};
