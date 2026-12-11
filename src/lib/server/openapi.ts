/**
 * OpenAPI 3.1 description of /api/v1, served at /api/v1/openapi.json. A test checks that every
 * route under src/routes/api/v1 and every method it exports is documented here, and nothing else.
 */
import pkg from '../../../package.json';
import { USAGE_REASONS } from './services/usage.ts';
import { MAX_HORIZON_DAYS, STATS_DAYS, STATS_SECTIONS } from './services/metrics.ts';

type Schema = Record<string, unknown>;
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema => ({
	type: 'object',
	properties,
	...(required.length ? { required } : {})
});
const decimal: Schema = { oneOf: [{ type: 'number' }, { type: 'string' }] };
const date: Schema = { type: 'string', format: 'date' };
const text: Schema = { type: 'string' };

const errors = (...codes: number[]) =>
	Object.fromEntries(
		codes.map((c) => [String(c), { $ref: `#/components/responses/E${c}` }])
	) as Record<string, unknown>;

const ok = (description: string, schema: Schema = { type: 'object' }, status = '200') => ({
	[status]: { description, content: { 'application/json': { schema } } }
});

const pathParam = (name: string) => ({
	name,
	in: 'path',
	required: true,
	schema: { type: 'string' }
});
const query = (name: string, description: string, schema: Schema = text) => ({
	name,
	in: 'query',
	required: false,
	description,
	schema
});
const int: Schema = { type: 'integer' };
const counts = (keys: readonly string[]): Schema =>
	obj(Object.fromEntries(keys.map((k) => [k, int])), [...keys]);
const buckets: Schema = {
	type: 'array',
	description: 'zero-filled; `start` is the day, or the Monday of the week',
	items: obj({ start: date, count: int }, ['start', 'count'])
};
const amount: Schema = obj({ amount: { type: 'number' }, unit: text }, ['amount', 'unit']);

const body = (schema: Schema) => ({
	required: true,
	content: { 'application/json': { schema } }
});

export function openApiDocument(): Schema {
	return {
		openapi: '3.1.0',
		info: {
			title: 'readykit API',
			version: pkg.version,
			description:
				'Read and change your collections with a personal key (`Authorization: Bearer rk_…`), ' +
				'created under Settings → API tokens. A key opens one collection or all of yours; either ' +
				'way it can do no more than your role in a collection allows, and a `read` key only ' +
				'reads. Collection endpoints live under `/collections/{cid}/…` (list them with ' +
				'`GET /collections`). The older paths without `{cid}` work for single-collection keys ' +
				'only. PATCH changes only the fields sent; DELETE moves to the trash. Errors are ' +
				'`{ "error": code, "message": text, "issues"?: [...] }`.'
		},
		servers: [{ url: '/api/v1' }],
		security: [{ bearer: [] }],
		components: {
			securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
			schemas: {
				Error: obj(
					{
						error: text,
						message: text,
						issues: {
							type: 'array',
							items: obj({ path: text, message: text })
						}
					},
					['error', 'message']
				),
				UseInput: obj(
					{
						reason: { type: 'string', enum: [...USAGE_REASONS] },
						quantity: { ...decimal, description: 'simple items: amount used' },
						lines: {
							type: 'array',
							description: 'batched items: the batch(es) used — required',
							items: obj({ batch_id: text, quantity: decimal }, ['batch_id', 'quantity'])
						},
						note: text,
						add_to_shopping: { type: 'boolean' }
					},
					['reason']
				),
				BatchInput: obj(
					{
						quantity: decimal,
						acquired_on: date,
						acquired_precision: { type: 'string', enum: ['day', 'month', 'year'] },
						printed_expiry: date,
						estimated_expiry: date,
						opened_on: date,
						price: decimal,
						currency: { type: 'string', maxLength: 3 },
						vendor: text,
						notes: text
					},
					['quantity']
				),
				Stats: obj(
					{
						today: date,
						days: { type: 'integer', enum: [...STATS_DAYS] },
						from: { ...date, description: 'first day of the window; it ends today' },
						horizon_days: int,
						counts: counts([
							'items',
							'kits',
							'locations',
							'batches',
							'points',
							'shopping_open',
							'overdue',
							'due_soon',
							'expiring',
							'rotate_soon',
							'restock',
							'needs_first_test',
							'kits_attention'
						]),
						kits: counts(['ok', 'due', 'incomplete', 'expired', 'total']),
						readiness: {
							type: 'array',
							items: obj(
								{
									id: text,
									name: text,
									pinned: { type: 'boolean' },
									total: amount,
									target: { oneOf: [amount, { type: 'null' }] },
									progress: { type: ['number', 'null'] },
									days_of_supply: { type: ['number', 'null'] }
								},
								['id', 'name', 'pinned', 'total', 'target', 'progress', 'days_of_supply']
							)
						},
						expiries: obj({ expired: int, weeks: buckets }, ['expired', 'weeks']),
						usage: obj(
							{
								unit: { type: 'string', enum: ['day', 'week'] },
								buckets,
								by_reason: counts(USAGE_REASONS),
								total: int
							},
							['unit', 'buckets', 'by_reason', 'total']
						),
						inspections: counts(['ok', 'attention', 'failed', 'total']),
						activity: obj({ items_added: buckets, batches_acquired: buckets }, [
							'items_added',
							'batches_acquired'
						])
					},
					['today', 'days', 'from', 'horizon_days']
				),
				ItemInput: obj({
					name: text,
					notes: text,
					purpose: text,
					category_id: text,
					category: { ...text, description: 'a category name instead of category_id' },
					location_id: text,
					location: {
						...text,
						description: 'a location path ("House / Basement") instead of location_id'
					},
					parent_item_id: { ...text, description: 'the kit this item is inside' },
					in_kit: { ...text, description: 'a kit name instead of parent_item_id' },
					create_missing: {
						type: 'boolean',
						description: 'create a named category or location that does not exist yet'
					},
					unit: text,
					size_amount: decimal,
					size_unit: text,
					tracking: { type: 'string', enum: ['simple', 'batched'] },
					quantity: { ...decimal, description: 'simple items only' },
					min_quantity: decimal,
					rotate_window_days: int,
					status: { type: 'string', enum: ['active', 'on_order', 'retired'] },
					consumable: { type: 'boolean' },
					is_kit: { type: 'boolean' },
					restock_flag: { type: 'boolean' },
					restock_reason: text,
					needs_first_test: { type: 'boolean' },
					tags: {
						type: 'array',
						description: 'tag ids, or "new:<name>" to use or create a tag by name',
						items: text
					}
				}),
				LocationInput: obj({
					name: text,
					kind: { type: 'string', enum: ['area', 'room', 'container'] },
					parent_id: text,
					description: text
				}),
				TaxonomyInput: obj({ name: text, color: { ...text, description: '#rrggbb' } }),
				PointInput: obj({
					name: text,
					checklist: text,
					interval_value: int,
					interval_unit: { type: 'string', enum: ['days', 'months', 'years'] },
					cap_at_expiry: { type: 'boolean' }
				}),
				ShoppingInput: obj({ text, quantity: decimal, item_id: text, reason: text }, ['text']),
				ImportRows: obj(
					{
						rows: {
							type: 'array',
							items: {
								type: 'object',
								description:
									'export column names as keys: id, name, location, in_kit, category, tags, ' +
									'quantity, unit, tracking, expiry, consumable, is_kit, status, min_quantity, ' +
									'restock_flag, notes'
							}
						}
					},
					['rows']
				),
				ImportPlan: obj({
					dry_run: { type: 'boolean' },
					counts: counts(['create', 'update', 'unchanged', 'error']),
					rows: {
						type: 'array',
						items: obj({
							line: int,
							name: text,
							action: { type: 'string', enum: ['create', 'update', 'unchanged', 'error'] },
							item_id: { type: ['string', 'null'] },
							changes: { type: 'array', items: text },
							errors: { type: 'array', items: text },
							notes: { type: 'array', items: text }
						})
					},
					new_locations: { type: 'array', items: text },
					new_categories: { type: 'array', items: text },
					new_tags: { type: 'array', items: text },
					ignored_columns: { type: 'array', items: text }
				}),
				RestockInput: obj({ restock_flag: { type: 'boolean' }, restock_reason: text }, [
					'restock_flag'
				]),
				InspectionInput: obj(
					{
						result: { type: 'string', enum: ['ok', 'attention', 'failed'] },
						performed_on: { ...date, description: 'defaults to today in the collection' },
						notes: text,
						quantity_counted: decimal
					},
					['result']
				),
				BarcodeInput: obj(
					{
						code: {
							...text,
							description: 'printable text, no spaces (UPC/EAN digits, Code 128, QR text)'
						},
						symbology: { ...text, description: 'optional label for the code type, e.g. ean13' }
					},
					['code']
				),
				GroupInput: obj(
					{
						name: text,
						description: text,
						display_unit: { ...text, description: 'a unit code, e.g. gal, L, ea' },
						membership: { type: 'string', enum: ['manual', 'rule'] },
						rule: {
							type: 'object',
							description:
								'rule groups only: { mode: "all"|"any", conditions: [{ field: "tag"|"category"|"name", negate, value }] }'
						},
						target_amount: { ...decimal, description: 'more than 0' },
						daily_need: { ...decimal, description: 'more than 0' },
						pinned: { type: 'boolean' }
					},
					['name', 'display_unit', 'membership']
				)
			},
			responses: {
				E400: {
					description: 'Invalid input',
					content: { 'application/json': { schema: ref('Error') } }
				},
				E401: {
					description: 'Missing, unknown or revoked token',
					content: { 'application/json': { schema: ref('Error') } }
				},
				E403: {
					description: 'The token or role does not allow this',
					content: { 'application/json': { schema: ref('Error') } }
				},
				E404: {
					description: 'Not found in this collection',
					content: { 'application/json': { schema: ref('Error') } }
				},
				E409: {
					description: 'Conflict (e.g. the code is already on another item in the collection)',
					content: { 'application/json': { schema: ref('Error') } }
				}
			}
		},
		paths: {
			'/me': {
				get: {
					summary:
						'The key: user, scope, whether it is account-wide, and the collection(s) it opens',
					responses: { ...ok('Token info'), ...errors(401) }
				}
			},
			'/collections': {
				get: {
					summary: 'The collections this key opens, with your role in each',
					responses: { ...ok('Collections'), ...errors(401) }
				}
			},
			...collectionPaths(),
			'/openapi.json': {
				get: {
					summary: 'This document',
					security: [],
					responses: ok('OpenAPI document')
				}
			}
		}
	};
}

type Op = Record<string, unknown> & { parameters?: unknown[]; summary: string };

const itemsQuery = [
	query('q', 'full-text search'),
	query('location', 'location id'),
	query('subtree', '1 = include sub-locations', { type: 'string', enum: ['1', '0'] }),
	query('category', 'category id'),
	query('tag', 'tag id'),
	query('status', 'item status', { type: 'string', enum: ['active', 'on_order', 'retired'] }),
	query('consumable', '1 = consumable items only, 0 = the others', {
		type: 'string',
		enum: ['1', '0']
	}),
	query('kits', '1 = kits only', { type: 'string', enum: ['1', '0'] }),
	query('limit', '1–1000, default 200', { type: 'integer' })
];

const write = (
	summary: string,
	input: Schema | null,
	params: string[],
	status = '200',
	extra: number[] = []
): Op => ({
	summary,
	parameters: params.map(pathParam),
	...(input ? { requestBody: body(input) } : {}),
	responses: {
		...ok(summary, { type: 'object' }, status),
		...errors(400, 401, 403, ...(params.length ? [404] : []), ...extra)
	}
});
const read = (summary: string, params: string[] = [], extra: unknown[] = []): Op => ({
	summary,
	parameters: [...params.map(pathParam), ...extra],
	responses: { ...ok(summary), ...errors(401, 403, ...(params.length ? [404] : [])) }
});
const patchNote = ' (only the fields sent change)';

/** Collection operations, relative to /collections/{cid}. */
function collectionOps(): Record<string, Record<string, Op>> {
	return {
		'/items': {
			get: read('Items and kits with quantities', [], itemsQuery),
			post: write(
				'Create an item (category, location path and in_kit may be names)',
				ref('ItemInput'),
				[],
				'201'
			)
		},
		'/items/{id}': {
			get: read('One item: tags, location path, batches, inspection points, kit status', ['id']),
			patch: write('Update an item' + patchNote, ref('ItemInput'), ['id']),
			delete: write('Move an item to the trash', null, ['id'])
		},
		'/items/{id}/restore': { post: write('Restore an item from the trash', null, ['id']) },
		'/items/{id}/use': {
			post: write(
				'Record a Use (consumable items only; batched items must name the batches)',
				ref('UseInput'),
				['id'],
				'201'
			)
		},
		'/items/{id}/restock': {
			post: write('Flag or clear "needs restocking"', ref('RestockInput'), ['id'])
		},
		'/items/{id}/minimums': {
			post: write(
				"A kit: set each content item's minimum to its current count; returns { changed }",
				obj({ replace: { type: 'boolean' } }, []),
				['id']
			)
		},
		'/items/{id}/inspect': {
			post: write(
				'Inspect now: `point` is one of the item\'s point ids or "general"',
				{ allOf: [ref('InspectionInput'), obj({ point: text }, ['point'])] },
				['id'],
				'201'
			)
		},
		'/items/{id}/batches': {
			get: read("The item's batches", ['id']),
			post: write('Add a batch', ref('BatchInput'), ['id'], '201')
		},
		'/items/{id}/points': {
			get: read("The item's inspection points", ['id']),
			post: write('Add an inspection point', ref('PointInput'), ['id'], '201')
		},
		'/batches/{bid}': {
			patch: write('Update a batch' + patchNote, ref('BatchInput'), ['bid']),
			delete: write('Move a batch to the trash', null, ['bid'])
		},
		'/points/{pid}': {
			patch: write('Update an inspection point' + patchNote, ref('PointInput'), ['pid']),
			delete: write('Move an inspection point to the trash', null, ['pid'])
		},
		'/points/{pid}/inspections': {
			get: read(
				"The point's inspections, newest first",
				['pid'],
				[query('limit', '1–500, default 50', int)]
			),
			post: write(
				'Record an inspection; returns the point with its new next_due',
				ref('InspectionInput'),
				['pid'],
				'201'
			)
		},
		'/items/{id}/barcodes': {
			get: read("The item's barcodes", ['id']),
			post: write('Attach a barcode to an item', ref('BarcodeInput'), ['id'], '201', [409])
		},
		'/items/{id}/barcodes/{bcid}': {
			delete: write('Remove a barcode from an item', null, ['id', 'bcid'])
		},
		'/barcodes/{code}': {
			get: read('Resolve a scanned code to the live item(s) carrying it', ['code'])
		},
		'/locations': {
			get: read('Location tree'),
			post: write('Create a location', ref('LocationInput'), [], '201')
		},
		'/locations/{lid}': {
			get: read('One location', ['lid']),
			patch: write('Update a location' + patchNote, ref('LocationInput'), ['lid']),
			delete: write('Move an empty location to the trash', null, ['lid'])
		},
		'/categories': {
			get: read('Categories'),
			post: write('Create a category', ref('TaxonomyInput'), [], '201')
		},
		'/categories/{tid}': {
			patch: write('Rename or recolour a category' + patchNote, ref('TaxonomyInput'), ['tid']),
			delete: write('Move a category to the trash', null, ['tid'])
		},
		'/tags': {
			get: read('Tags'),
			post: write('Create a tag', ref('TaxonomyInput'), [], '201')
		},
		'/tags/{tid}': {
			patch: write('Rename or recolour a tag' + patchNote, ref('TaxonomyInput'), ['tid']),
			delete: write('Move a tag to the trash', null, ['tid'])
		},
		'/shopping': {
			get: read(
				'Shopping list',
				[],
				[query('status', 'filter', { type: 'string', enum: ['open', 'bought', 'dismissed'] })]
			),
			post: write('Add a shopping list entry', ref('ShoppingInput'), [], '201')
		},
		'/shopping/{sid}': {
			patch: write(
				'Mark an entry bought, dismissed or open',
				obj({ status: { type: 'string', enum: ['open', 'bought', 'dismissed'] } }, ['status']),
				['sid']
			)
		},
		'/kits': { get: read('Kits with status') },
		'/groups': {
			get: read('Groups with totals'),
			post: write('Create a group', ref('GroupInput'), [], '201')
		},
		'/groups/{gid}': {
			patch: write('Update a group' + patchNote, ref('GroupInput'), ['gid']),
			delete: write('Move a group to the trash', null, ['gid'])
		},
		'/groups/{gid}/members': {
			post: write(
				'Add a manual member to a group',
				obj({ item_id: text }, ['item_id']),
				['gid'],
				'201'
			)
		},
		'/groups/{gid}/members/{iid}': {
			delete: write('Remove a manual member from a group', null, ['gid', 'iid'])
		},
		'/upcoming': {
			get: read('Overdue and due soon, expiring, rotate soon, restock, kits, first tests')
		},
		'/stats': {
			get: {
				summary: 'Collection metrics for charts (only the sections in `include` are returned)',
				parameters: [
					query('days', 'window for usage, inspections and activity (default 30)', {
						type: 'integer',
						enum: [...STATS_DAYS]
					}),
					query('horizon', `expiry horizon in days, 1–${MAX_HORIZON_DAYS} (default 90)`, int),
					query('include', 'comma-separated sections (default all)', {
						type: 'string',
						description: STATS_SECTIONS.join(', ')
					})
				],
				responses: { ...ok('Stats', ref('Stats')), ...errors(400, 401, 403) }
			}
		},
		'/import': {
			post: {
				summary:
					'Create or update many items: a text/csv body (the export columns) or JSON { rows }. ' +
					'All rows are applied or none; ?dry_run=1 only returns the plan.',
				parameters: [
					query('dry_run', '1 = plan only, write nothing', { type: 'string', enum: ['1', '0'] })
				],
				requestBody: {
					required: true,
					content: {
						'text/csv': { schema: { type: 'string' } },
						'application/json': { schema: ref('ImportRows') }
					}
				},
				responses: {
					...ok('The plan that was (or would be) carried out', ref('ImportPlan')),
					...errors(400, 401, 403)
				}
			}
		}
	};
}

/** The paths before D-107, kept for collection-bound keys with the methods they had. */
const LEGACY: Record<string, string[]> = {
	'/items': ['get'],
	'/items/{id}': ['get'],
	'/items/{id}/use': ['post'],
	'/items/{id}/batches': ['post'],
	'/items/{id}/restock': ['post'],
	'/points/{pid}/inspections': ['post'],
	'/locations': ['get'],
	'/kits': ['get'],
	'/groups': ['get'],
	'/shopping': ['get'],
	'/upcoming': ['get'],
	'/stats': ['get']
};

function collectionPaths(): Record<string, Record<string, Op>> {
	const out: Record<string, Record<string, Op>> = {};
	for (const [rel, ops] of Object.entries(collectionOps())) {
		out[`/collections/{cid}${rel}`] = Object.fromEntries(
			Object.entries(ops).map(([m, op]) => [
				m,
				{ ...op, parameters: [pathParam('cid'), ...(op.parameters ?? [])] }
			])
		);
		const legacy = LEGACY[rel];
		if (legacy)
			out[rel] = Object.fromEntries(
				legacy.map((m) => [
					m,
					{
						...ops[m],
						summary: `${ops[m].summary} — collection-bound keys only`,
						deprecated: true
					}
				])
			);
	}
	return out;
}
