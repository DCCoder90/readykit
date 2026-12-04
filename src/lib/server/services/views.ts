/**
 * Saved views: a person's named items-list queries in one collection (shown in the sidebar, the
 * command palette and as landing pages). Personal UI state, like prefs: private to the person, no
 * trash and no history. Reading the collection is enough, so viewers can save views too.
 */
import { z } from 'zod';
import { parseItemQuery, toQueryString } from '../item-filters.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { assertRead, nowIso, tx, type Access, type Svc } from './context.ts';
import { parse, reqText } from './validate.ts';

/** Most views one person keeps in one collection. */
export const MAX_VIEWS = 50;
/** Longest view title. */
export const VIEW_NAME_MAX = 60;

export interface SavedView {
	id: string;
	name: string;
	/** canonical items-list query string, without '?' */
	query: string;
}

const nameInput = z.object({ name: reqText(VIEW_NAME_MAX) });
const viewInput = nameInput.extend({ query: z.string().max(2000).default('') });

/** The items-list link of a view. */
export function viewHref(collectionId: string, query: string): string {
	const path = `/c/${collectionId}/items`;
	return query ? `${path}?${query}` : path;
}

/** The person's views in this collection, in their order. */
export async function listViews(svc: Svc, access: Access): Promise<SavedView[]> {
	assertRead(access);
	return svc.db
		.selectFrom('saved_views')
		.select(['id', 'name', 'query'])
		.where('user_id', '=', access.userId)
		.where('collection_id', '=', access.collectionId)
		.orderBy('position')
		.orderBy('created_at')
		.orderBy('id')
		.execute();
}

/** Saves the query (normalised to its canonical form) under a title, after the others. */
export async function createView(svc: Svc, access: Access, raw: unknown): Promise<SavedView> {
	assertRead(access);
	const data = parse(viewInput, raw);
	const query = toQueryString(parseItemQuery(data.query));
	return tx(svc, async (s) => {
		const views = await listViews(s, access);
		if (views.length >= MAX_VIEWS)
			throw new AppError('too_many_views', `at most ${MAX_VIEWS} views per collection`);
		const now = nowIso(s);
		const row = {
			id: newId(),
			collection_id: access.collectionId,
			user_id: access.userId,
			name: data.name,
			query,
			position: views.length,
			created_at: now,
			updated_at: now
		};
		await s.db.insertInto('saved_views').values(row).execute();
		return { id: row.id, name: row.name, query };
	});
}

export async function renameView(
	svc: Svc,
	access: Access,
	id: string,
	raw: unknown
): Promise<void> {
	assertRead(access);
	const { name } = parse(nameInput, raw);
	const r = await svc.db
		.updateTable('saved_views')
		.set({ name, updated_at: nowIso(svc) })
		.where('id', '=', id)
		.where('user_id', '=', access.userId)
		.where('collection_id', '=', access.collectionId)
		.executeTakeFirst();
	if (Number(r.numUpdatedRows) === 0) throw new AppError('not_found', 'view not found');
}

export async function deleteView(svc: Svc, access: Access, id: string): Promise<void> {
	assertRead(access);
	const r = await svc.db
		.deleteFrom('saved_views')
		.where('id', '=', id)
		.where('user_id', '=', access.userId)
		.where('collection_id', '=', access.collectionId)
		.executeTakeFirst();
	if (Number(r.numDeletedRows) === 0) throw new AppError('not_found', 'view not found');
}

/** Moves a view one place up or down (no-op at either end); positions are renumbered 0…n-1. */
export async function moveView(
	svc: Svc,
	access: Access,
	id: string,
	dir: 'up' | 'down'
): Promise<void> {
	assertRead(access);
	if (dir !== 'up' && dir !== 'down') throw new AppError('validation', 'dir must be up or down');
	await tx(svc, async (s) => {
		const views = await listViews(s, access);
		const at = views.findIndex((v) => v.id === id);
		if (at === -1) throw new AppError('not_found', 'view not found');
		const to = dir === 'up' ? at - 1 : at + 1;
		if (to >= 0 && to < views.length) [views[at], views[to]] = [views[to], views[at]];
		for (const [position, v] of views.entries())
			await s.db
				.updateTable('saved_views')
				.set({ position })
				.where('id', '=', v.id)
				.where('user_id', '=', access.userId)
				.execute();
	});
}

/**
 * One of the person's views by id, in any collection (for the landing page), or null. The caller
 * still checks that the person can open that collection.
 */
export async function findOwnView(
	svc: Svc,
	userId: string,
	id: string
): Promise<(SavedView & { collection_id: string }) | null> {
	return (
		(await svc.db
			.selectFrom('saved_views')
			.select(['id', 'name', 'query', 'collection_id'])
			.where('id', '=', id)
			.where('user_id', '=', userId)
			.executeTakeFirst()) ?? null
	);
}
