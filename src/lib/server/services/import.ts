/**
 * Bulk item import (D-108): CSV text (the export's columns) or JSON rows → a plan (create, update,
 * unchanged, error per row, plus the locations, categories and tags it would create) → applied in
 * one transaction, all or nothing. Every write goes through the item, location and taxonomy
 * services, so validation, history, search and auto-shopping behave as in the UI.
 *
 * Matching: an `id` must be an item of this collection; otherwise name + placement (location path,
 * or the kit named in `in_kit`), case-insensitively. Only the columns present in the file are
 * applied to an existing item; a present but empty cell clears that value (category, tags, notes,
 * minimum, location). A row whose values already match is `unchanged` and is not written.
 */
import { AppError } from '../errors.ts';
import { parseCsv } from '../csv.ts';
import { newTagValue, splitTagText, tagKey } from '../../tags.ts';
import { assertWrite, tx, type Access, type Svc } from './context.ts';
import { createLocation, listLocations, locationPaths } from './locations.ts';
import { createTaxonomy, listTaxonomy } from './taxonomy.ts';
import { createItem, itemInput, itemInputFromRow, patchItem, type Item } from './items.ts';
import { addBatch } from './batches.ts';
import { isIsoDate } from './time.ts';

/** Export columns, in order (D-97: stable snake_case data headers, never translated). */
export const ITEM_CSV_COLUMNS = [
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
	'notes',
	'next_due',
	'earliest_expiry',
	'restock_flag',
	'updated_at'
] as const;

/** Columns the import reads. `expiry` is import-only: the first batch of a new batched item. */
const IMPORTED = new Set([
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
	'notes',
	'restock_flag',
	'expiry'
]);

export const IMPORT_MAX_ROWS = 5000;

export type ImportAction = 'create' | 'update' | 'unchanged' | 'error';

export interface ImportRow {
	/** 1-based line of the row in the file (the header is line 1); JSON rows count from 1 */
	line: number;
	name: string;
	action: ImportAction;
	item_id: string | null;
	/** the fields an update changes */
	changes: string[];
	errors: string[];
	/** non-blocking remarks (e.g. a batched item's quantity is not changed by an update) */
	notes: string[];
}

export interface ImportPlan {
	rows: ImportRow[];
	counts: Record<ImportAction, number>;
	new_locations: string[];
	new_categories: string[];
	new_tags: string[];
	/** columns in the file that the import does not read */
	ignored_columns: string[];
}

export interface ImportInput {
	/** lower-case column names present in the input */
	columns: string[];
	rows: { line: number; cells: Record<string, string> }[];
}

// ---------------------------------------------------------------- input

/** CSV text → rows keyed by lower-case header. Header problems are a `validation` error. */
export function importInputFromCsv(text: string): ImportInput {
	let table: string[][];
	try {
		table = parseCsv(text);
	} catch {
		throw new AppError('validation', 'the file is not valid CSV (a quoted field never ends)');
	}
	if (!table.length) throw new AppError('validation', 'the file is empty');
	const columns = table[0].map((h) => h.trim().toLowerCase());
	if (!columns.includes('name')) throw new AppError('validation', 'the file needs a name column');
	const dup = columns.find((c, i) => c && columns.indexOf(c) !== i);
	if (dup) throw new AppError('validation', `the column ${dup} appears twice`);
	const rows = table.slice(1).map((r, i) => ({
		line: i + 2,
		cells: Object.fromEntries(columns.map((c, j) => [c, (r[j] ?? '').trim()]))
	}));
	if (rows.length > IMPORT_MAX_ROWS)
		throw new AppError('validation', `at most ${IMPORT_MAX_ROWS} rows per import`);
	return { columns: columns.filter(Boolean), rows };
}

/** A JSON value as a CSV cell: arrays join with "; ", booleans become 1/0. */
function cellText(v: unknown): string {
	if (Array.isArray(v)) return v.map(cellText).join('; ');
	if (typeof v === 'boolean') return v ? '1' : '0';
	if (typeof v === 'string') return v.trim();
	if (typeof v === 'number') return String(v);
	if (v === null || v === undefined) return '';
	return JSON.stringify(v);
}

/** JSON rows (`{ rows: [{ name, location, … }] }`) → the same shape as a CSV. */
export function importInputFromJson(body: unknown): ImportInput {
	const rows = (body as { rows?: unknown })?.rows;
	if (!Array.isArray(rows) || !rows.length)
		throw new AppError('validation', 'rows must be a non-empty array');
	if (rows.length > IMPORT_MAX_ROWS)
		throw new AppError('validation', `at most ${IMPORT_MAX_ROWS} rows per import`);
	const columns = new Set<string>();
	const out = (rows as unknown[]).map((r, i) => {
		if (typeof r !== 'object' || r === null || Array.isArray(r))
			throw new AppError('validation', `row ${i + 1} must be an object`);
		const cells: Record<string, string> = {};
		for (const [k, v] of Object.entries(r as Record<string, unknown>)) {
			const key = k.trim().toLowerCase();
			columns.add(key);
			cells[key] = cellText(v);
		}
		return { line: i + 1, cells };
	});
	if (!columns.has('name')) throw new AppError('validation', 'rows need a name');
	return { columns: [...columns], rows: out };
}

// ---------------------------------------------------------------- parsing cells

const TRUE = new Set(['1', 'true', 'yes', 'y']);
const FALSE = new Set(['0', 'false', 'no', 'n']);

/** "House / Basement" → ['House', 'Basement'] (empty parts dropped). */
export const pathParts = (text: string): string[] =>
	text
		.split('/')
		.map((s) => s.trim())
		.filter(Boolean);
const pathKey = (parts: string[]) => parts.join(' / ').toLowerCase();

interface Parsed {
	id: string | null;
	name: string;
	/** undefined = column absent; [] = no location */
	location?: string[];
	inKit?: string | null;
	category?: string | null;
	tags?: string[];
	notes?: string | null;
	expiry?: string | null;
	/** values handed to itemInput as is */
	fields: Record<string, unknown>;
	errors: string[];
}

function parseRow(cells: Record<string, string>, has: (c: string) => boolean): Parsed {
	const errors: string[] = [];
	const fields: Record<string, unknown> = {};
	const bool = (col: string) => {
		if (!has(col) || cells[col] === '') return;
		const v = cells[col].toLowerCase();
		if (TRUE.has(v)) fields[col] = true;
		else if (FALSE.has(v)) fields[col] = false;
		else errors.push(`${col} must be yes or no (1/0, true/false)`);
	};
	const num = (col: string, blankIsNull: boolean) => {
		if (!has(col)) return;
		const raw = cells[col].replace(',', '.');
		if (raw === '') {
			if (blankIsNull) fields[col] = null;
			return;
		}
		const n = Number(raw);
		if (!Number.isFinite(n)) errors.push(`${col} must be a number`);
		else if (n < 0) errors.push(`${col} must not be negative`);
		else fields[col] = n;
	};
	bool('is_kit');
	bool('consumable');
	bool('restock_flag');
	num('quantity', false);
	num('min_quantity', true);
	for (const col of ['status', 'tracking', 'unit'] as const)
		if (has(col) && cells[col] !== '') fields[col] = cells[col].toLowerCase();
	if (fields.unit) fields.unit = cells.unit; // units keep their case ("L", "fl oz")

	const p: Parsed = { id: cells.id || null, name: cells.name ?? '', fields, errors };
	if (!p.name) errors.push('name is required');
	if (has('location')) p.location = pathParts(cells.location);
	if (has('in_kit')) p.inKit = cells.in_kit || null;
	if (p.location?.length && p.inKit)
		errors.push('an item is either in a location or inside a kit, not both');
	if (has('category')) p.category = cells.category || null;
	if (has('tags'))
		p.tags = cells.tags
			.split(';')
			.flatMap((t) => splitTagText(t))
			.filter(Boolean);
	if (has('notes')) p.notes = cells.notes || null;
	if (has('expiry')) {
		p.expiry = cells.expiry || null;
		if (p.expiry && !isIsoDate(p.expiry)) errors.push('expiry must be a YYYY-MM-DD date');
	}
	if (fields.is_kit === true && fields.consumable === true) errors.push('a kit is not consumable');
	return p;
}

// ---------------------------------------------------------------- collection state

interface State {
	items: Item[];
	byId: Map<string, Item>;
	/** match key (name + placement) → items */
	byKey: Map<string, Item[]>;
	/** lower name → items, for files without placement columns */
	byName: Map<string, Item[]>;
	tagNames: Map<string, string[]>;
	batchTotal: Map<string, number>;
	locByPath: Map<string, string>;
	locPath: Map<string, string>;
	catByName: Map<string, string>;
	catName: Map<string, string>;
	tagKeys: Set<string>;
	kitsByName: Map<string, Item[]>;
}

const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => m.set(k, [...(m.get(k) ?? []), v]);

async function loadState(svc: Svc, access: Access): Promise<State> {
	const items = await svc.db
		.selectFrom('items')
		.selectAll()
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.execute();
	const byId = new Map(items.map((i) => [i.id, i]));
	const locs = locationPaths(await listLocations(svc, access));
	const locByPath = new Map<string, string>();
	for (const [id, path] of locs)
		if (!locByPath.has(path.toLowerCase())) locByPath.set(path.toLowerCase(), id);
	const cats = await listTaxonomy(svc, access, 'category');
	const catByName = new Map<string, string>();
	for (const c of cats)
		if (!catByName.has(c.name.toLowerCase())) catByName.set(c.name.toLowerCase(), c.id);
	const tags = await listTaxonomy(svc, access, 'tag');
	const tagName = new Map(tags.map((t) => [t.id, t.name]));
	const tagNames = new Map<string, string[]>();
	const links = await svc.db
		.selectFrom('item_tags as it')
		.innerJoin('items as i', 'i.id', 'it.item_id')
		.select(['it.item_id', 'it.tag_id'])
		.where('i.collection_id', '=', access.collectionId)
		.where('i.deleted_at', 'is', null)
		.execute();
	for (const l of links) {
		const n = tagName.get(l.tag_id);
		if (n) push(tagNames, l.item_id, n);
	}
	const totals = await svc.db
		.selectFrom('batches')
		.select(['item_id', (eb) => eb.fn.sum<number>('quantity').as('total')])
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.groupBy('item_id')
		.execute();
	const s: State = {
		items,
		byId,
		byKey: new Map(),
		byName: new Map(),
		tagNames,
		batchTotal: new Map(totals.map((t) => [t.item_id, Number(t.total)])),
		locByPath,
		locPath: locs,
		catByName,
		catName: new Map(cats.map((c) => [c.id, c.name])),
		tagKeys: new Set(tags.map((t) => tagKey(t.name))),
		kitsByName: new Map()
	};
	for (const i of items) {
		push(s.byKey, itemKey(s, i), i);
		push(s.byName, i.name.toLowerCase(), i);
		if (i.is_kit) push(s.kitsByName, i.name.toLowerCase(), i);
	}
	return s;
}

function itemKey(s: State, i: Item): string {
	const placement = i.parent_item_id
		? `kit:${(s.byId.get(i.parent_item_id)?.name ?? '').toLowerCase()}`
		: `loc:${(i.location_id ? (s.locPath.get(i.location_id) ?? '') : '').toLowerCase()}`;
	return `${i.name.toLowerCase()}|${placement}`;
}

// ---------------------------------------------------------------- planning

interface Planned {
	row: ImportRow;
	parsed: Parsed;
	target: Item | null;
	/** kit row this one goes into, when that kit is created by an earlier row */
	pendingKit: string | null;
}

const PLACEHOLDER = 'pending';

function plan(s: State, input: ImportInput): { plan: ImportPlan; planned: Planned[] } {
	const has = (c: string) => input.columns.includes(c);
	const ignored = input.columns.filter((c) => !IMPORTED.has(c));
	const newLocations = new Set<string>();
	const newCategories = new Map<string, string>();
	const newTags = new Map<string, string>();
	const seen = new Map<string, number>();
	const newKits = new Map<string, number>(); // lower name → line of the row creating it
	const planned: Planned[] = [];

	for (const { line, cells } of input.rows) {
		const p = parseRow(cells, has);
		const row: ImportRow = {
			line,
			name: p.name,
			action: 'error',
			item_id: null,
			changes: [],
			errors: p.errors,
			notes: []
		};
		const entry: Planned = { row, parsed: p, target: null, pendingKit: null };
		planned.push(entry);

		// the kit it goes into
		let kitId: string | null | undefined;
		if (p.inKit) {
			const kits = s.kitsByName.get(p.inKit.toLowerCase()) ?? [];
			if (kits.length > 1) p.errors.push(`more than one kit is named ${p.inKit}`);
			else if (kits.length === 1) kitId = kits[0].id;
			else if (newKits.has(p.inKit.toLowerCase())) {
				kitId = PLACEHOLDER;
				entry.pendingKit = p.inKit.toLowerCase();
			} else p.errors.push(`no kit is named ${p.inKit} (a kit row must come first)`);
		} else if (p.inKit === null) kitId = null;

		// match
		let target: Item | null = null;
		if (p.id) {
			target = s.byId.get(p.id) ?? null;
			if (!target) p.errors.push('no item with this id in this collection');
		} else if (p.name) {
			const key =
				p.inKit !== undefined && p.inKit !== null
					? `${p.name.toLowerCase()}|kit:${p.inKit.toLowerCase()}`
					: p.location !== undefined
						? `${p.name.toLowerCase()}|loc:${pathKey(p.location)}`
						: null;
			const found = key ? (s.byKey.get(key) ?? []) : (s.byName.get(p.name.toLowerCase()) ?? []);
			if (found.length > 1)
				p.errors.push('more than one item matches this name and place; add the id column');
			else target = found[0] ?? null;
		}
		const dupKey = target
			? `id:${target.id}`
			: `new:${p.name.toLowerCase()}|${p.inKit ? `kit:${p.inKit.toLowerCase()}` : `loc:${pathKey(p.location ?? [])}`}`;
		const first = seen.get(dupKey);
		if (first !== undefined) p.errors.push(`the same item as line ${first}`);
		else seen.set(dupKey, line);
		entry.target = target;
		row.item_id = target?.id ?? null;

		// references
		let locationId: string | null | undefined;
		if (p.location !== undefined) {
			if (!p.location.length) locationId = null;
			else {
				for (let i = 1; i <= p.location.length; i++) {
					const prefix = p.location.slice(0, i);
					if (!s.locByPath.has(pathKey(prefix))) newLocations.add(prefix.join(' / '));
				}
				locationId = s.locByPath.get(pathKey(p.location)) ?? PLACEHOLDER;
			}
		}
		let categoryId: string | null | undefined;
		if (p.category !== undefined) {
			categoryId =
				p.category === null ? null : (s.catByName.get(p.category.toLowerCase()) ?? PLACEHOLDER);
			if (categoryId === PLACEHOLDER && p.category && !newCategories.has(p.category.toLowerCase()))
				newCategories.set(p.category.toLowerCase(), p.category);
		}
		for (const t of p.tags ?? [])
			if (!s.tagKeys.has(tagKey(t)) && !newTags.has(tagKey(t))) newTags.set(tagKey(t), t);

		// validate the whole item as the service will see it
		const overlay: Record<string, unknown> = { ...p.fields };
		if (p.name) overlay.name = p.name;
		if (p.notes !== undefined) overlay.notes = p.notes;
		if (categoryId !== undefined) overlay.category_id = categoryId;
		if (p.tags !== undefined) overlay.tags = p.tags.map(newTagValue);
		if (locationId !== undefined) {
			overlay.location_id = locationId;
			if (locationId && kitId === undefined) overlay.parent_item_id = null;
		}
		if (kitId !== undefined) {
			overlay.parent_item_id = kitId;
			if (kitId && locationId === undefined) overlay.location_id = null;
		}
		const base = target ? itemInputFromRow(target, []) : {};
		const full = { ...base, ...overlay };
		if (!target && p.fields.is_kit === true) full.consumable = false;
		const checked = itemInput.safeParse(full);
		if (!checked.success)
			for (const issue of checked.error.issues)
				p.errors.push(`${issue.path.join('.') || 'row'}: ${issue.message}`);
		else if (checked.data.is_kit && checked.data.consumable)
			p.errors.push('a kit is not consumable');

		if (p.errors.length) continue;
		if (p.fields.is_kit === true && !target) newKits.set(p.name.toLowerCase(), line);

		if (!target) {
			row.action = 'create';
			if (full.tracking !== 'batched' && p.expiry)
				row.notes.push('expiry is only used for batched items');
			continue;
		}
		// what an update changes
		const changes: string[] = [];
		const cmp = (field: string, before: unknown, after: unknown) => {
			if (after !== undefined && (before ?? null) !== (after ?? null)) changes.push(field);
		};
		cmp('name', target.name, p.name);
		cmp('notes', target.notes, p.notes);
		cmp('status', target.status, p.fields.status);
		cmp('tracking', target.tracking, p.fields.tracking);
		cmp('unit', target.unit, p.fields.unit);
		cmp('min_quantity', target.min_quantity, p.fields.min_quantity);
		for (const f of ['is_kit', 'consumable', 'restock_flag'] as const)
			cmp(f, !!target[f], p.fields[f]);
		if (categoryId !== undefined) cmp('category', target.category_id, categoryId);
		if (locationId !== undefined) cmp('location', target.location_id, locationId);
		if (kitId !== undefined) cmp('in_kit', target.parent_item_id, kitId);
		if (p.tags !== undefined) {
			const now = new Set((s.tagNames.get(target.id) ?? []).map(tagKey));
			const next = new Set(p.tags.map(tagKey));
			if (now.size !== next.size || [...next].some((k) => !now.has(k))) changes.push('tags');
		}
		const tracking = (p.fields.tracking as string | undefined) ?? target.tracking;
		if (p.fields.quantity !== undefined) {
			if (tracking === 'simple' && target.tracking === 'simple')
				cmp('quantity', Number(target.quantity), p.fields.quantity);
			else if (
				tracking === 'batched' &&
				Number(p.fields.quantity) !== (s.batchTotal.get(target.id) ?? 0)
			)
				row.notes.push('quantity of a batched item is changed per batch, not by the import');
		}
		if (p.expiry) row.notes.push('expiry is only used when the import creates an item');
		row.changes = changes;
		row.action = changes.length ? 'update' : 'unchanged';
	}

	const counts: Record<ImportAction, number> = { create: 0, update: 0, unchanged: 0, error: 0 };
	for (const { row } of planned) counts[row.action]++;
	return {
		planned,
		plan: {
			rows: planned.map((p) => p.row),
			counts,
			new_locations: [...newLocations],
			new_categories: [...newCategories.values()],
			new_tags: [...newTags.values()],
			ignored_columns: ignored
		}
	};
}

/** What importing `input` would do. Writes nothing. */
export async function planImport(
	svc: Svc,
	access: Access,
	input: ImportInput
): Promise<ImportPlan> {
	assertWrite(access);
	return plan(await loadState(svc, access), input).plan;
}

// ---------------------------------------------------------------- applying

/**
 * Applies `input` in one transaction and returns the plan it carried out. Refuses (validation,
 * nothing written) when any row has an error.
 */
export async function applyImport(
	svc: Svc,
	access: Access,
	input: ImportInput
): Promise<ImportPlan> {
	assertWrite(access);
	return tx(svc, async (s) => {
		const state = await loadState(s, access);
		const { plan: result, planned } = plan(state, input);
		if (result.counts.error)
			throw new AppError(
				'validation',
				`${result.counts.error} row(s) have errors; nothing was imported`,
				result.rows
					.filter((r) => r.action === 'error')
					.map((r) => ({ path: `line ${r.line}`, message: r.errors.join('; ') }))
			);

		const ensureLocation = async (parts: string[]): Promise<string> => {
			let parent: string | null = null;
			for (let i = 1; i <= parts.length; i++) {
				const key = pathKey(parts.slice(0, i));
				let id = state.locByPath.get(key);
				if (!id) {
					id = (await createLocation(s, access, { name: parts[i - 1], parent_id: parent })).id;
					state.locByPath.set(key, id);
				}
				parent = id;
			}
			return parent as string;
		};
		const ensureCategory = async (name: string): Promise<string> => {
			let id = state.catByName.get(name.toLowerCase());
			if (!id) {
				id = (await createTaxonomy(s, access, 'category', { name })).id;
				state.catByName.set(name.toLowerCase(), id);
			}
			return id;
		};
		const createdKits = new Map<string, string>();

		for (const { row, parsed: p, target, pendingKit } of planned) {
			if (row.action === 'unchanged') continue;
			const patch: Record<string, unknown> = { ...p.fields, name: p.name };
			if (p.notes !== undefined) patch.notes = p.notes;
			if (p.tags !== undefined) patch.tags = p.tags.map(newTagValue);
			if (p.category !== undefined)
				patch.category_id = p.category ? await ensureCategory(p.category) : null;
			if (p.location !== undefined)
				patch.location_id = p.location.length ? await ensureLocation(p.location) : null;
			if (p.inKit !== undefined)
				patch.parent_item_id = p.inKit
					? pendingKit
						? createdKits.get(pendingKit)
						: state.kitsByName.get(p.inKit.toLowerCase())?.[0].id
					: null;
			if (target) {
				// a batched item's count lives in its batches
				if ((p.fields.tracking ?? target.tracking) === 'batched') delete patch.quantity;
				await patchItem(s, access, target.id, patch);
				continue;
			}
			const item = await createItem(s, access, patch);
			row.item_id = item.id;
			if (item.is_kit) createdKits.set(item.name.toLowerCase(), item.id);
			const qty = Number(p.fields.quantity ?? 0);
			if (item.tracking === 'batched' && (qty > 0 || p.expiry))
				await addBatch(s, access, item.id, { quantity: qty, printed_expiry: p.expiry ?? null });
		}
		return result;
	});
}

// ---------------------------------------------------------------- names in API bodies

/**
 * API item bodies may name things instead of passing ids: `category` (a name), `location` (a path
 * like "House / Basement") and `in_kit` (a kit's name). They become `category_id`, `location_id`
 * and `parent_item_id`; missing categories and locations are created only with
 * `create_missing: true`. Runs in the caller's transaction.
 */
export async function resolveItemNames(
	svc: Svc,
	access: Access,
	body: Record<string, unknown>
): Promise<Record<string, unknown>> {
	const out = { ...body };
	const create = body.create_missing === true;
	delete out.create_missing;
	const text = (k: string): string | null | undefined => {
		const v = body[k];
		if (v === undefined) return undefined;
		if (v === null || v === '') return null;
		if (typeof v !== 'string') throw new AppError('validation', `${k} must be text`);
		return v.trim();
	};
	const unknown = (k: string, what: string) =>
		new AppError('validation', `unknown ${what}`, [
			{ path: k, message: `unknown ${what} (send create_missing: true to create it)` }
		]);

	const category = text('category');
	delete out.category;
	if (category === null) out.category_id = null;
	else if (category) {
		const found = (await listTaxonomy(svc, access, 'category')).find(
			(c) => c.name.toLowerCase() === category.toLowerCase()
		);
		if (found) out.category_id = found.id;
		else if (create)
			out.category_id = (await createTaxonomy(svc, access, 'category', { name: category })).id;
		else throw unknown('category', 'category');
	}

	const location = text('location');
	delete out.location;
	if (location === null) out.location_id = null;
	else if (location) {
		const parts = pathParts(location);
		const byPath = new Map<string, string>();
		for (const [id, path] of locationPaths(await listLocations(svc, access)))
			if (!byPath.has(path.toLowerCase())) byPath.set(path.toLowerCase(), id);
		let parent: string | null = null;
		for (let i = 1; i <= parts.length; i++) {
			const key = pathKey(parts.slice(0, i));
			let id = byPath.get(key);
			if (!id) {
				if (!create) throw unknown('location', 'location');
				id = (await createLocation(svc, access, { name: parts[i - 1], parent_id: parent })).id;
			}
			parent = id;
		}
		out.location_id = parent;
	}

	const kit = text('in_kit');
	delete out.in_kit;
	if (kit === null) out.parent_item_id = null;
	else if (kit) {
		const kits = await svc.db
			.selectFrom('items')
			.select('id')
			.where('collection_id', '=', access.collectionId)
			.where('deleted_at', 'is', null)
			.where('is_kit', '=', 1)
			.where((eb) => eb(eb.fn('lower', ['name']), '=', kit.toLowerCase()))
			.execute();
		if (kits.length !== 1)
			throw new AppError(
				'validation',
				kits.length ? 'more than one kit has that name' : 'unknown kit',
				[
					{
						path: 'in_kit',
						message: kits.length ? 'more than one kit has that name' : 'unknown kit'
					}
				]
			);
		out.parent_item_id = kits[0].id;
	}
	return out;
}
