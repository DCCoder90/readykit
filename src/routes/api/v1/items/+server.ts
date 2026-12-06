import { api } from '#lib/server/api.ts';
import { listItems } from '#lib/server/services/items.ts';
import type { RequestHandler } from './$types';

const STATUSES = ['active', 'on_order', 'retired'] as const;

/** Items (and kits) with their current quantity. Filters: q, location, subtree, category, tag, status, consumable, kits, limit. */
export const GET: RequestHandler = api(async (event, access) => {
	const p = event.url.searchParams;
	const status = p.get('status');
	const consumable = p.get('consumable');
	const limit = Number(p.get('limit') ?? 200);
	return {
		items: await listItems(event.locals.app.svc, access, {
			q: p.get('q') ?? undefined,
			locationId: p.get('location') ?? undefined,
			subtree: p.get('subtree') === '1' || p.get('subtree') === 'true',
			categoryId: p.get('category') ?? undefined,
			tagId: p.get('tag') ?? undefined,
			status: STATUSES.find((s) => s === status),
			consumable: consumable === '1' ? true : consumable === '0' ? false : undefined,
			kitsOnly: p.get('kits') === '1' || p.get('kits') === 'true',
			limit: Number.isFinite(limit) ? Math.min(Math.max(1, limit), 1000) : 200
		})
	};
});
