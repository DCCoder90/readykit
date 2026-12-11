/**
 * The /api/v1 endpoints. Each `+server.ts` under src/routes/api/v1 re-exports one of these groups,
 * so the canonical /collections/{cid}/… tree and the older collection-bound paths share one
 * implementation (D-107). Path parameters: `cid` collection, `id` item, `bid` batch, `pid` point,
 * `lid` location, `tid` category or tag, `sid` shopping entry.
 */
import type { RequestEvent } from '@sveltejs/kit';
import { api, apiUser, jsonBody } from './api.ts';
import { AppError } from './errors.ts';
import { tx } from './services/context.ts';
import {
	createItem,
	deleteItem,
	getItemDetail,
	listItems,
	patchItem,
	restoreItem,
	setRestock
} from './services/items.ts';
import { addBatch, deleteBatch, getBatch, listBatches, updateBatch } from './services/batches.ts';
import {
	createPoint,
	deletePoint,
	getPoint,
	inspectItem,
	listInspections,
	listPoints,
	recordInspection,
	updatePoint
} from './services/inspections.ts';
import { kitStatus, allKitStatuses, setKitMinimums } from './services/kits.ts';
import {
	createLocation,
	deleteLocation,
	getLocation,
	locationTree,
	updateLocation
} from './services/locations.ts';
import {
	createTaxonomy,
	deleteTaxonomy,
	listTaxonomy,
	updateTaxonomy,
	type TaxonomyKind
} from './services/taxonomy.ts';
import { addShopping, listShopping, setShoppingStatus } from './services/shopping.ts';
import { useItem } from './services/usage.ts';
import { addBarcode, findByCode, listBarcodes, removeBarcode } from './services/barcodes.ts';
import {
	addGroupMember,
	allGroupTotals,
	createGroup,
	deleteGroup,
	getGroup,
	removeGroupMember,
	updateGroup
} from './services/groups.ts';
import { parseStoredGroupRule } from './services/match.ts';
import { dashboard } from './services/dashboard.ts';
import {
	collectionStats,
	DEFAULT_HORIZON_DAYS,
	STATS_SECTIONS,
	type StatsSection
} from './services/metrics.ts';
import { listCollectionsForUser } from './services/collections.ts';
import {
	applyImport,
	importInputFromCsv,
	importInputFromJson,
	planImport,
	resolveItemNames
} from './services/import.ts';

type Ev = RequestEvent<Partial<Record<string, string>>>;
const param = (e: Ev, name: string): string => e.params[name] ?? '';
const svcOf = (e: Ev) => e.locals.app.svc;
/** Body keys laid over current values: a PATCH changes only what it sends (D-109). */
const overlay = (base: Record<string, unknown>, body: Record<string, unknown>) => {
	for (const [k, v] of Object.entries(body)) if (k in base) base[k] = v;
	return base;
};
const deleted = { deleted: true };

// ------------------------------------------------------------------ user level

export const me = {
	/** Who the key belongs to, and which collection(s) it opens. */
	GET: apiUser<Ev>(async (e, p) => {
		const db = svcOf(e).db;
		const user = await db
			.selectFrom('users')
			.select(['id', 'name'])
			.where('id', '=', p.userId)
			.executeTakeFirstOrThrow();
		const mine = await listCollectionsForUser(svcOf(e), p.userId);
		const collections = p.collectionId ? mine.filter((c) => c.id === p.collectionId) : mine;
		if (p.collectionId && !collections.length) throw new AppError('unauthorized', 'invalid token');
		return {
			user,
			scope: p.scope,
			account_wide: p.collectionId === null,
			// the collection-bound shape of earlier versions
			collection: p.collectionId
				? { id: collections[0].id, name: collections[0].name, timezone: collections[0].timezone }
				: null,
			role: p.collectionId ? collections[0].role : null,
			collections
		};
	})
};

export const collections = {
	/** The collections this key opens, with your role in each. */
	GET: apiUser<Ev>(async (e, p) => {
		const mine = await listCollectionsForUser(svcOf(e), p.userId);
		return { collections: p.collectionId ? mine.filter((c) => c.id === p.collectionId) : mine };
	})
};

// ------------------------------------------------------------------ items

const ITEM_STATUSES = ['active', 'on_order', 'retired'] as const;

export const items = {
	/** Items (and kits) with their current quantity. Filters: q, location, subtree, category, tag, status, consumable, kits, limit. */
	GET: api<Ev>(async (e, access) => {
		const p = e.url.searchParams;
		const status = p.get('status');
		const consumable = p.get('consumable');
		const limit = Number(p.get('limit') ?? 200);
		return {
			items: await listItems(svcOf(e), access, {
				q: p.get('q') ?? undefined,
				locationId: p.get('location') ?? undefined,
				subtree: p.get('subtree') === '1' || p.get('subtree') === 'true',
				categoryId: p.get('category') ?? undefined,
				tagId: p.get('tag') ?? undefined,
				status: ITEM_STATUSES.find((s) => s === status),
				consumable: consumable === '1' ? true : consumable === '0' ? false : undefined,
				kitsOnly: p.get('kits') === '1' || p.get('kits') === 'true',
				limit: Number.isFinite(limit) ? Math.min(Math.max(1, limit), 1000) : 200
			})
		};
	}),
	/** Create an item. `category`, `location` (a path) and `in_kit` may be names. */
	POST: api<Ev>(async (e, access) => {
		const body = await jsonBody(e.request);
		return {
			item: await tx(svcOf(e), async (s) =>
				createItem(s, access, await resolveItemNames(s, access, body))
			)
		};
	}, 201)
};

export const item = {
	/** One item with tags, location path, batches, inspection points and (for kits) the kit status. */
	GET: api<Ev>(async (e, access) => {
		const svc = svcOf(e);
		const id = param(e, 'id');
		const detail = await getItemDetail(svc, access, id);
		return {
			...detail,
			batches: await listBatches(svc, access, id),
			points: await listPoints(svc, access, id),
			kit_status: detail.item.is_kit ? await kitStatus(svc, access, id) : null
		};
	}),
	/** Change only the fields sent. */
	PATCH: api<Ev>(async (e, access) => {
		const body = await jsonBody(e.request);
		return {
			item: await tx(svcOf(e), async (s) =>
				patchItem(s, access, param(e, 'id'), await resolveItemNames(s, access, body))
			)
		};
	}),
	/** Move to the trash (restorable). */
	DELETE: api<Ev>(async (e, access) => {
		await deleteItem(svcOf(e), access, param(e, 'id'));
		return deleted;
	})
};

export const itemRestore = {
	/** Bring an item back from the trash. */
	POST: api<Ev>(async (e, access) => {
		await restoreItem(svcOf(e), access, param(e, 'id'));
		return { restored: true };
	})
};

export const itemUse = {
	/** Record a Use. Batched items need `lines: [{ batch_id, quantity }]`; simple items `quantity`. */
	POST: api<Ev>(
		async (e, access) => ({
			usage: await useItem(svcOf(e), access, param(e, 'id'), await jsonBody(e.request))
		}),
		201
	)
};

export const itemRestock = {
	/** Flag or clear "needs restocking": `{ restock_flag: true, restock_reason?: "…" }`. */
	POST: api<Ev>(async (e, access) => ({
		item: await setRestock(svcOf(e), access, param(e, 'id'), await jsonBody(e.request))
	}))
};

export const itemMinimums = {
	/** A kit's contents: set each minimum to the current count (`{ replace: true }` overwrites). */
	POST: api<Ev>(async (e, access) => {
		const body = await jsonBody(e.request);
		return setKitMinimums(svcOf(e), access, param(e, 'id'), { replace: body.replace === true });
	})
};

export const itemInspect = {
	/** Inspect now: `point` is one of the item's point ids or `general` (an unscheduled check). */
	POST: api<Ev>(async (e, access) => {
		const body = await jsonBody(e.request);
		return inspectItem(
			svcOf(e),
			access,
			param(e, 'id'),
			typeof body.point === 'string' ? body.point : '',
			body
		);
	}, 201)
};

// ------------------------------------------------------------------ batches

export const itemBatches = {
	/** The item's live batches with their effective expiry. */
	GET: api<Ev>(async (e, access) => ({
		batches: await listBatches(svcOf(e), access, param(e, 'id'))
	})),
	/** Add a batch to a batched item. */
	POST: api<Ev>(
		async (e, access) => ({
			batch: await addBatch(svcOf(e), access, param(e, 'id'), await jsonBody(e.request))
		}),
		201
	)
};

export const batch = {
	/** Change only the fields sent. */
	PATCH: api<Ev>(async (e, access) => {
		const svc = svcOf(e);
		const b = await getBatch(svc, access, param(e, 'bid'));
		const base: Record<string, unknown> = {
			quantity: b.quantity,
			acquired_on: b.acquired_on,
			acquired_precision: b.acquired_precision,
			printed_expiry: b.printed_expiry,
			estimated_expiry: b.estimated_expiry,
			opened_on: b.opened_on,
			price: b.price,
			currency: b.currency,
			vendor: b.vendor,
			notes: b.notes
		};
		return {
			batch: await updateBatch(svc, access, b.id, overlay(base, await jsonBody(e.request)))
		};
	}),
	DELETE: api<Ev>(async (e, access) => {
		await deleteBatch(svcOf(e), access, param(e, 'bid'));
		return deleted;
	})
};

// ------------------------------------------------------------------ barcodes

export const itemBarcodes = {
	/** The codes on this item. */
	GET: api<Ev>(async (e, access) => ({
		barcodes: await listBarcodes(svcOf(e), access, param(e, 'id'))
	})),
	/** Attach a code: `{ code, symbology? }`. A code belongs to one live item per collection (409). */
	POST: api<Ev>(
		async (e, access) => ({
			barcode: await addBarcode(svcOf(e), access, param(e, 'id'), await jsonBody(e.request))
		}),
		201
	)
};

export const itemBarcode = {
	/** Remove a code (a hard delete; the change history keeps it). */
	DELETE: api<Ev>(async (e, access) => {
		await removeBarcode(svcOf(e), access, param(e, 'bcid'));
		return deleted;
	})
};

export const collectionBarcode = {
	/** Resolve a scanned code to the live item(s) in the collection carrying it. */
	GET: api<Ev>(async (e, access) => ({
		items: await findByCode(svcOf(e), access, param(e, 'code'))
	}))
};

// ------------------------------------------------------------------ inspection points

export const itemPoints = {
	/** The item's inspection points with their next due date. */
	GET: api<Ev>(async (e, access) => ({
		points: await listPoints(svcOf(e), access, param(e, 'id'))
	})),
	/** Add an inspection point (`interval_value` + `interval_unit`, or neither for no schedule). */
	POST: api<Ev>(
		async (e, access) => ({
			point: await createPoint(svcOf(e), access, param(e, 'id'), await jsonBody(e.request))
		}),
		201
	)
};

export const point = {
	/** Change only the fields sent. */
	PATCH: api<Ev>(async (e, access) => {
		const svc = svcOf(e);
		const p = await getPoint(svc, access, param(e, 'pid'));
		const base: Record<string, unknown> = {
			name: p.name,
			checklist: p.checklist,
			interval_value: p.interval_value,
			interval_unit: p.interval_unit,
			cap_at_expiry: !!p.cap_at_expiry
		};
		return {
			point: await updatePoint(svc, access, p.id, overlay(base, await jsonBody(e.request)))
		};
	}),
	DELETE: api<Ev>(async (e, access) => {
		await deletePoint(svcOf(e), access, param(e, 'pid'));
		return deleted;
	})
};

export const pointInspections = {
	/** The point's inspections, newest first (`?limit=`, default 50). */
	GET: api<Ev>(async (e, access) => {
		const limit = Number(e.url.searchParams.get('limit') ?? 50);
		return {
			inspections: await listInspections(
				svcOf(e),
				access,
				param(e, 'pid'),
				Number.isFinite(limit) ? Math.min(Math.max(1, limit), 500) : 50
			)
		};
	}),
	/** Record an inspection of a point; the response has the point's new next_due. */
	POST: api<Ev>(
		async (e, access) =>
			recordInspection(svcOf(e), access, param(e, 'pid'), await jsonBody(e.request)),
		201
	)
};

// ------------------------------------------------------------------ locations

export const locations = {
	/** The location tree. */
	GET: api<Ev>(async (e, access) => ({ locations: await locationTree(svcOf(e), access) })),
	/** Create a location (`name`, `kind` area|room|container, `parent_id`, `description`). */
	POST: api<Ev>(
		async (e, access) => ({
			location: await createLocation(svcOf(e), access, await jsonBody(e.request))
		}),
		201
	)
};

export const location = {
	GET: api<Ev>(async (e, access) => ({
		location: await getLocation(svcOf(e), access, param(e, 'lid'))
	})),
	/** Change only the fields sent. */
	PATCH: api<Ev>(async (e, access) => {
		const svc = svcOf(e);
		const l = await getLocation(svc, access, param(e, 'lid'));
		const base: Record<string, unknown> = {
			name: l.name,
			kind: l.kind,
			parent_id: l.parent_id,
			description: l.description
		};
		return {
			location: await updateLocation(svc, access, l.id, overlay(base, await jsonBody(e.request)))
		};
	}),
	/** Move to the trash; refused while it still holds items or locations. */
	DELETE: api<Ev>(async (e, access) => {
		await deleteLocation(svcOf(e), access, param(e, 'lid'));
		return deleted;
	})
};

// ------------------------------------------------------------------ categories and tags

const taxonomy = (kind: TaxonomyKind, key: 'categories' | 'tags', one: 'category' | 'tag') => ({
	list: {
		GET: api<Ev>(async (e, access) => ({ [key]: await listTaxonomy(svcOf(e), access, kind) })),
		POST: api<Ev>(
			async (e, access) => ({
				[one]: await createTaxonomy(svcOf(e), access, kind, await jsonBody(e.request))
			}),
			201
		)
	},
	one: {
		/** Change only the fields sent (`name`, `color`). */
		PATCH: api<Ev>(async (e, access) => {
			const svc = svcOf(e);
			const id = param(e, 'tid');
			const current = (await listTaxonomy(svc, access, kind)).find((t) => t.id === id);
			if (!current) throw new AppError('not_found', `${one} not found`);
			const base: Record<string, unknown> = { name: current.name, color: current.color };
			return {
				[one]: await updateTaxonomy(svc, access, kind, id, overlay(base, await jsonBody(e.request)))
			};
		}),
		DELETE: api<Ev>(async (e, access) => {
			await deleteTaxonomy(svcOf(e), access, kind, param(e, 'tid'));
			return deleted;
		})
	}
});
const cats = taxonomy('category', 'categories', 'category');
const tagGroup = taxonomy('tag', 'tags', 'tag');
export const categories = cats.list;
export const category = cats.one;
export const tags = tagGroup.list;
export const tag = tagGroup.one;

// ------------------------------------------------------------------ shopping

const SHOPPING_STATUSES = ['open', 'bought', 'dismissed'] as const;

export const shopping = {
	/** The shopping list (`?status=open|bought|dismissed`, default all). */
	GET: api<Ev>(async (e, access) => {
		const status = e.url.searchParams.get('status');
		return {
			shopping: await listShopping(svcOf(e), access, {
				status: SHOPPING_STATUSES.find((s) => s === status)
			})
		};
	}),
	/** Add an entry: `text`, optional `quantity`, `item_id`, `reason`. */
	POST: api<Ev>(
		async (e, access) => ({
			entry: await addShopping(svcOf(e), access, await jsonBody(e.request))
		}),
		201
	)
};

export const shoppingEntry = {
	/** Mark an entry `bought`, `dismissed` or `open` again: `{ status }`. */
	PATCH: api<Ev>(async (e, access) => {
		const body = await jsonBody(e.request);
		await setShoppingStatus(svcOf(e), access, param(e, 'sid'), body.status);
		return { id: param(e, 'sid'), status: body.status };
	})
};

// ------------------------------------------------------------------ overview

export const kits = {
	/** Every kit with its status (ok, due, incomplete, expired). */
	GET: api<Ev>(async (e, access) => ({ kits: await allKitStatuses(svcOf(e), access) }))
};

export const groups = {
	/** Every group with its totals, target progress and days of supply. */
	GET: api<Ev>(async (e, access) => ({ groups: await allGroupTotals(svcOf(e), access) })),
	/** Create a group: `name`, `display_unit`, `membership` (manual|rule), optional `rule`, `target_amount`, `daily_need`, `pinned`. */
	POST: api<Ev>(
		async (e, access) => ({
			group: await createGroup(svcOf(e), access, await jsonBody(e.request))
		}),
		201
	)
};

export const group = {
	/** Change only the fields sent (name, display_unit, target_amount, daily_need, rule, membership, pinned). */
	PATCH: api<Ev>(async (e, access) => {
		const svc = svcOf(e);
		const g = await getGroup(svc, access, param(e, 'gid'));
		const base: Record<string, unknown> = {
			name: g.name,
			description: g.description,
			display_unit: g.display_unit,
			membership: g.membership,
			// the parsed rule object, so a partial PATCH that leaves it alone re-validates cleanly
			rule: parseStoredGroupRule(g.rule) ?? undefined,
			target_amount: g.target_amount,
			daily_need: g.daily_need,
			pinned: g.pinned
		};
		return {
			group: await updateGroup(svc, access, g.id, overlay(base, await jsonBody(e.request)))
		};
	}),
	DELETE: api<Ev>(async (e, access) => {
		await deleteGroup(svcOf(e), access, param(e, 'gid'));
		return deleted;
	})
};

export const groupMembers = {
	/** Add a manual member: `{ item_id }` (rule groups take their members from the rule). */
	POST: api<Ev>(async (e, access) => {
		const body = await jsonBody(e.request);
		await addGroupMember(
			svcOf(e),
			access,
			param(e, 'gid'),
			typeof body.item_id === 'string' ? body.item_id : ''
		);
		return { ok: true };
	}, 201)
};

export const groupMember = {
	/** Remove a manual member. */
	DELETE: api<Ev>(async (e, access) => {
		await removeGroupMember(svcOf(e), access, param(e, 'gid'), param(e, 'iid'));
		return deleted;
	})
};

export const upcoming = {
	/** What needs attention: overdue / due soon, expiring, rotate soon, restock, kits, first tests. */
	GET: api<Ev>(async (e, access) => {
		const d = await dashboard(svcOf(e), access);
		return {
			today: d.today,
			soon_days: d.soonDays,
			overdue: d.overdue,
			due_soon: d.dueSoon,
			expiring: d.expiring,
			rotate_soon: d.rotateSoon,
			restock: d.restock,
			needs_first_test: d.needsFirstTest,
			kits: d.kits
		};
	})
};

const wholeNumber = (raw: string | null, fallback: number, name: string): number => {
	if (raw === null || raw === '') return fallback;
	if (!/^\d+$/.test(raw)) throw new AppError('validation', `${name} must be a whole number`);
	return Number(raw);
};

export const stats = {
	/** Collection metrics: counts, kits, readiness, expiries, usage, inspections, activity. */
	GET: api<Ev>(async (e, access) => {
		const p = e.url.searchParams;
		const raw = p.get('include');
		let include: StatsSection[] | undefined;
		if (raw) {
			const keys = raw
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean);
			const bad = keys.filter((k) => !(STATS_SECTIONS as readonly string[]).includes(k));
			if (bad.length) throw new AppError('validation', `unknown include: ${bad.join(', ')}`);
			include = keys as StatsSection[];
		}
		return collectionStats(svcOf(e), access, {
			days: wholeNumber(p.get('days'), 30, 'days'),
			horizonDays: wholeNumber(p.get('horizon'), DEFAULT_HORIZON_DAYS, 'horizon'),
			include
		});
	})
};

// ------------------------------------------------------------------ import

export const importItems = {
	/**
	 * Bulk create/update items: a `text/csv` body (the export's columns) or JSON `{ rows: [...] }`.
	 * `?dry_run=1` returns the plan without writing. All rows are applied or none.
	 */
	POST: api<Ev>(async (e, access) => {
		const type = e.request.headers.get('content-type') ?? '';
		const input = type.includes('text/csv')
			? importInputFromCsv(await e.request.text())
			: importInputFromJson(await jsonBody(e.request));
		const dry = ['1', 'true'].includes(e.url.searchParams.get('dry_run') ?? '');
		const plan = dry
			? await planImport(svcOf(e), access, input)
			: await applyImport(svcOf(e), access, input);
		return { dry_run: dry, ...plan };
	})
};
