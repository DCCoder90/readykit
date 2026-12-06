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
				'Read and update one collection with a personal token (`Authorization: Bearer rk_…`). ' +
				'Create tokens under Settings → API tokens. `read` tokens can only read; `write` tokens can ' +
				'also record inspections, uses, batches and restock flags (if your role in the ' +
				'collection allows writing). Errors are `{ "error": code, "message": text, "issues"?: [...] }`.'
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
				}
			}
		},
		paths: {
			'/me': {
				get: {
					summary: 'The token: user, collection, role and scope',
					responses: { ...ok('Token info'), ...errors(401) }
				}
			},
			'/items': {
				get: {
					summary: 'Items and kits with quantities',
					parameters: [
						query('q', 'full-text search'),
						query('location', 'location id'),
						query('subtree', '1 = include sub-locations', { type: 'string', enum: ['1', '0'] }),
						query('category', 'category id'),
						query('tag', 'tag id'),
						query('status', 'item status', {
							type: 'string',
							enum: ['active', 'on_order', 'retired']
						}),
						query('consumable', '1 = consumable items only, 0 = the others', {
							type: 'string',
							enum: ['1', '0']
						}),
						query('kits', '1 = kits only', { type: 'string', enum: ['1', '0'] }),
						query('limit', '1–1000, default 200', { type: 'integer' })
					],
					responses: { ...ok('Items'), ...errors(401, 403) }
				}
			},
			'/items/{id}': {
				get: {
					summary: 'One item: tags, location path, batches, inspection points, kit status',
					parameters: [pathParam('id')],
					responses: { ...ok('Item'), ...errors(401, 403, 404) }
				}
			},
			'/items/{id}/use': {
				post: {
					summary:
						'Record a Use (consumable items only, 400 otherwise; batched items must name the batches)',
					parameters: [pathParam('id')],
					requestBody: body(ref('UseInput')),
					responses: {
						...ok('Usage rows', { type: 'object' }, '201'),
						...errors(400, 401, 403, 404)
					}
				}
			},
			'/items/{id}/batches': {
				post: {
					summary: 'Add a batch',
					parameters: [pathParam('id')],
					requestBody: body(ref('BatchInput')),
					responses: {
						...ok('The batch', { type: 'object' }, '201'),
						...errors(400, 401, 403, 404)
					}
				}
			},
			'/items/{id}/restock': {
				post: {
					summary: 'Flag or clear "needs restocking"',
					parameters: [pathParam('id')],
					requestBody: body(ref('RestockInput')),
					responses: { ...ok('The item'), ...errors(400, 401, 403, 404) }
				}
			},
			'/points/{pid}/inspections': {
				post: {
					summary: 'Record an inspection; returns the point with its new next_due',
					parameters: [pathParam('pid')],
					requestBody: body(ref('InspectionInput')),
					responses: {
						...ok('Inspection and point', { type: 'object' }, '201'),
						...errors(400, 401, 403, 404)
					}
				}
			},
			'/locations': {
				get: { summary: 'Location tree', responses: { ...ok('Locations'), ...errors(401, 403) } }
			},
			'/kits': {
				get: { summary: 'Kits with status', responses: { ...ok('Kits'), ...errors(401, 403) } }
			},
			'/groups': {
				get: { summary: 'Groups with totals', responses: { ...ok('Groups'), ...errors(401, 403) } }
			},
			'/shopping': {
				get: {
					summary: 'Shopping list',
					parameters: [
						query('status', 'filter', { type: 'string', enum: ['open', 'bought', 'dismissed'] })
					],
					responses: { ...ok('Shopping rows'), ...errors(401, 403) }
				}
			},
			'/upcoming': {
				get: {
					summary: 'Overdue and due soon, expiring, rotate soon, restock, kits, first tests',
					responses: { ...ok('Upcoming'), ...errors(401, 403) }
				}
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
