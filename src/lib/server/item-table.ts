/** The items list as a table (page and CSV export): list rows plus location path, due and expiry. */
import { toListOptions, type ItemQuery } from './item-filters.ts';
import { itemDueExpiry, listItems, type ItemListRow } from './services/items.ts';
import { listLocations, locationPaths } from './services/locations.ts';
import type { Access, Svc } from './services/context.ts';

export interface ItemTableRow extends ItemListRow {
	/** "Parent / Child" path of the item's location, '' when it has none */
	location_path: string;
	next_due: string | null;
	earliest_expiry: string | null;
}

export async function loadItemTable(
	svc: Svc,
	access: Access,
	query: ItemQuery,
	limit: number
): Promise<{ rows: ItemTableRow[]; capped: boolean }> {
	const items = await listItems(svc, access, toListOptions(query, limit));
	const de = await itemDueExpiry(
		svc,
		access,
		items.map((i) => i.id)
	);
	const paths = locationPaths(await listLocations(svc, access));
	return {
		rows: items.map((i) => ({
			...i,
			location_path: (i.location_id && paths.get(i.location_id)) || '',
			next_due: de.get(i.id)?.next_due ?? null,
			earliest_expiry: de.get(i.id)?.earliest_expiry ?? null
		})),
		capped: items.length >= limit
	};
}
