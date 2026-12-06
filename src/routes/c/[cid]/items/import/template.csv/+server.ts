import { attachment, toCsv } from '#lib/server/csv.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { RequestHandler } from './$types';

/** Import columns in a friendly order; headers are data, never translated (D-97). */
const COLUMNS = [
	'name',
	'location',
	'in_kit',
	'category',
	'tags',
	'quantity',
	'unit',
	'tracking',
	'expiry',
	'consumable',
	'is_kit',
	'status',
	'min_quantity',
	'restock_flag',
	'notes'
];

const EXAMPLE = [
	'Gauze pads 2x2 in',
	'House / First aid kit',
	'',
	'Wound care',
	'first aid; sterile',
	24,
	'ea',
	'simple',
	'',
	'yes',
	'no',
	'active',
	10,
	'no',
	'Individually wrapped'
];

/** A starting file for the CSV import: the header row and one example row. */
export const GET: RequestHandler = async (event) => {
	await collectionAccess(event);
	return new Response(toCsv(COLUMNS, [EXAMPLE]), {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': attachment('readykit-import-template.csv'),
			'cache-control': 'private, no-store',
			'x-content-type-options': 'nosniff'
		}
	});
};
