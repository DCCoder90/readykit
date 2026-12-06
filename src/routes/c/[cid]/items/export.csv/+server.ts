import { attachment, fileSlug, toCsv } from '#lib/server/csv.ts';
import { parseItemQuery } from '#lib/server/item-filters.ts';
import { loadItemTable } from '#lib/server/item-table.ts';
import { todayIn } from '#lib/server/services/time.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { RequestHandler } from './$types';

/** Most rows one export holds (the page shows 500). */
const EXPORT_LIMIT = 10_000;

/** Column headers are data, not UI text: stable snake_case, never translated (D-97). */
const CSV_HEADER = [
	'id',
	'name',
	'is_kit',
	'consumable',
	'status',
	'tracking',
	'quantity',
	'unit',
	'min_quantity',
	'location',
	'in_kit',
	'category',
	'tags',
	'next_due',
	'earliest_expiry',
	'restock_flag',
	'updated_at'
] as const;

/** The items list as CSV, with the same query parameters as the page (session auth). */
export const GET: RequestHandler = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const query = parseItemQuery(event.url.searchParams);
	const { rows } = await loadItemTable(svc, access, query, EXPORT_LIMIT);

	const tags = new Map<string, string[]>();
	const ids = rows.map((r) => r.id);
	for (let i = 0; i < ids.length; i += 500) {
		const found = await svc.db
			.selectFrom('item_tags as it')
			.innerJoin('tags as t', 't.id', 'it.tag_id')
			.select(['it.item_id', 't.name'])
			.where('it.item_id', 'in', ids.slice(i, i + 500))
			.where('t.deleted_at', 'is', null)
			.orderBy('t.name')
			.execute();
		for (const t of found) tags.set(t.item_id, [...(tags.get(t.item_id) ?? []), t.name]);
	}

	const csv = toCsv(
		CSV_HEADER,
		rows.map((r) => [
			r.id,
			r.name,
			r.is_kit ? 1 : 0,
			r.consumable ? 1 : 0,
			r.status,
			r.tracking,
			r.qty,
			r.unit,
			r.min_quantity,
			r.location_path,
			r.parent_name,
			r.category_name,
			(tags.get(r.id) ?? []).join('; '),
			r.next_due,
			r.earliest_expiry,
			r.restock_flag ? 1 : 0,
			r.updated_at
		])
	);
	const collection = await svc.db
		.selectFrom('collections')
		.select('name')
		.where('id', '=', access.collectionId)
		.executeTakeFirstOrThrow();
	const filename = `readykit-${fileSlug(collection.name)}-items-${todayIn(access.timezone, svc.now())}.csv`;
	return new Response(csv, {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': attachment(filename),
			'cache-control': 'private, no-store',
			'x-content-type-options': 'nosniff'
		}
	});
};
