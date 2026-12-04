/** Locations: a tree per collection (area / room / container), each with a QR label slug. */
import { z } from 'zod';
import type { Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId, newSlug } from '../ids.ts';
import { assertRead, assertWrite, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { reindexItems } from './search.ts';
import { optId, optText, parse, reqText } from './validate.ts';

export type Location = Row<'locations'>;

const input = z.object({
	name: reqText(120),
	kind: z.enum(['area', 'room', 'container']).default('area'),
	parent_id: optId,
	description: optText(2000)
});

export async function getLocation(svc: Svc, access: Access, id: string): Promise<Location> {
	assertRead(access);
	const row = await svc.db
		.selectFrom('locations')
		.selectAll()
		.where('id', '=', id)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.executeTakeFirst();
	if (!row) throw new AppError('not_found', 'location not found');
	return row;
}

export async function listLocations(svc: Svc, access: Access): Promise<Location[]> {
	assertRead(access);
	return svc.db
		.selectFrom('locations')
		.selectAll()
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.orderBy('name')
		.execute();
}

/** Ancestors from root to the location itself. */
export async function locationPath(svc: Svc, access: Access, id: string): Promise<Location[]> {
	const all = new Map((await listLocations(svc, access)).map((l) => [l.id, l]));
	const out: Location[] = [];
	let cur = all.get(id);
	const seen = new Set<string>();
	while (cur && !seen.has(cur.id)) {
		seen.add(cur.id);
		out.unshift(cur);
		cur = cur.parent_id ? all.get(cur.parent_id) : undefined;
	}
	return out;
}

/** Ids of the location and all its live descendants. */
export async function subtreeIds(svc: Svc, access: Access, id: string): Promise<string[]> {
	const all = await listLocations(svc, access);
	const children = new Map<string | null, string[]>();
	for (const l of all) children.set(l.parent_id, [...(children.get(l.parent_id) ?? []), l.id]);
	const out: string[] = [];
	const stack = [id];
	while (stack.length) {
		const cur = stack.pop() as string;
		if (out.includes(cur)) continue;
		out.push(cur);
		stack.push(...(children.get(cur) ?? []));
	}
	return out;
}

async function assertParent(
	svc: Svc,
	access: Access,
	parentId: string | null | undefined,
	selfId?: string
) {
	if (!parentId) return null;
	await getLocation(svc, access, parentId).catch(() => {
		throw new AppError('validation', 'unknown parent location', [
			{ path: 'parent_id', message: 'unknown location' }
		]);
	});
	if (selfId && (await subtreeIds(svc, access, selfId)).includes(parentId)) {
		throw new AppError('cycle', 'a location cannot be moved inside itself');
	}
	return parentId;
}

export async function createLocation(svc: Svc, access: Access, raw: unknown): Promise<Location> {
	assertWrite(access);
	const data = parse(input, raw);
	return tx(svc, async (s) => {
		const now = nowIso(s);
		const row: Location = {
			id: newId(),
			collection_id: access.collectionId,
			parent_id: await assertParent(s, access, data.parent_id),
			name: data.name,
			kind: data.kind,
			description: data.description ?? null,
			label_slug: newSlug(),
			created_at: now,
			updated_at: now,
			deleted_at: null
		};
		await s.db.insertInto('locations').values(row).execute();
		await recordHistory(s, access, 'location', row.id, 'create', null, row);
		return row;
	});
}

/** Items located (directly) in any of these locations. */
async function itemsIn(svc: Svc, locationIds: string[]): Promise<string[]> {
	if (!locationIds.length) return [];
	const rows = await svc.db
		.selectFrom('items')
		.select('id')
		.where('location_id', 'in', locationIds)
		.execute();
	return rows.map((r) => r.id);
}

export async function updateLocation(
	svc: Svc,
	access: Access,
	id: string,
	raw: unknown
): Promise<Location> {
	assertWrite(access);
	const data = parse(input, raw);
	return tx(svc, async (s) => {
		const before = await getLocation(s, access, id);
		const after: Location = {
			...before,
			name: data.name,
			kind: data.kind,
			description: data.description ?? null,
			parent_id: await assertParent(s, access, data.parent_id, id),
			updated_at: nowIso(s)
		};
		await s.db.updateTable('locations').set(after).where('id', '=', id).execute();
		const moved = before.parent_id !== after.parent_id;
		await recordHistory(s, access, 'location', id, moved ? 'move' : 'update', before, after);
		// location names are part of item search text
		await reindexItems(s, await itemsIn(s, await subtreeIds(s, access, id)));
		return after;
	});
}

/** Deleting is only allowed when nothing live is inside (move or delete the contents first). */
export async function deleteLocation(svc: Svc, access: Access, id: string): Promise<void> {
	assertWrite(access);
	await tx(svc, async (s) => {
		const before = await getLocation(s, access, id);
		const child = await s.db
			.selectFrom('locations')
			.select('id')
			.where('parent_id', '=', id)
			.where('deleted_at', 'is', null)
			.executeTakeFirst();
		const item = await s.db
			.selectFrom('items')
			.select('id')
			.where('location_id', '=', id)
			.where('deleted_at', 'is', null)
			.executeTakeFirst();
		if (child || item)
			throw new AppError('location_not_empty', 'move or delete the contents first');
		const now = nowIso(s);
		await s.db
			.updateTable('locations')
			.set({ deleted_at: now, updated_at: now })
			.where('id', '=', id)
			.execute();
		await recordHistory(s, access, 'location', id, 'delete', before, {
			...before,
			deleted_at: now
		});
	});
}

/** QR target: resolve a label slug among the collections the user belongs to. */
export async function findLocationBySlug(
	svc: Svc,
	userId: string,
	slug: string
): Promise<{ collectionId: string; locationId: string } | null> {
	const row = await svc.db
		.selectFrom('locations as l')
		.innerJoin('memberships as m', 'm.collection_id', 'l.collection_id')
		.select(['l.id', 'l.collection_id'])
		.where('l.label_slug', '=', slug)
		.where('l.deleted_at', 'is', null)
		.where('m.user_id', '=', userId)
		.executeTakeFirst();
	return row ? { collectionId: row.collection_id, locationId: row.id } : null;
}

export interface LocationNode extends Location {
	depth: number;
}

/** Depth-first ordered tree, for pickers and the locations page. */
export async function locationTree(svc: Svc, access: Access): Promise<LocationNode[]> {
	const all = await listLocations(svc, access);
	const ids = new Set(all.map((l) => l.id));
	const children = new Map<string | null, Location[]>();
	for (const l of all) {
		const key = l.parent_id && ids.has(l.parent_id) ? l.parent_id : null;
		children.set(key, [...(children.get(key) ?? []), l]);
	}
	const out: LocationNode[] = [];
	const walk = (parent: string | null, depth: number) => {
		for (const l of children.get(parent) ?? []) {
			out.push({ ...l, depth });
			walk(l.id, depth + 1);
		}
	};
	walk(null, 0);
	return out;
}

/** "Parent / Child" path text per location id, from a list or tree of live locations. */
export function locationPaths(all: Location[]): Map<string, string> {
	const byId = new Map(all.map((l) => [l.id, l]));
	const out = new Map<string, string>();
	const path = (l: Location, seen: Set<string>): string => {
		const done = out.get(l.id);
		if (done !== undefined) return done;
		const parent = l.parent_id ? byId.get(l.parent_id) : undefined;
		const text =
			parent && !seen.has(parent.id)
				? `${path(parent, new Set([...seen, l.id]))} / ${l.name}`
				: l.name;
		out.set(l.id, text);
		return text;
	};
	for (const l of all) path(l, new Set([l.id]));
	return out;
}
