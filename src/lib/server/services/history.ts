import type { HistoryAction, Row } from '../db/schema.ts';
import { newId } from '../ids.ts';
import { nowIso, type Access, type Svc } from './context.ts';

export type EntityType =
	| 'collection'
	| 'membership'
	| 'location'
	| 'category'
	| 'tag'
	| 'item'
	| 'batch'
	| 'kit_template'
	| 'kit_template_line'
	| 'inspection_point'
	| 'inspection'
	| 'usage'
	| 'barcode'
	| 'group'
	| 'attachment'
	| 'shopping'
	| 'notifier';

const json = (v: unknown): string | null =>
	v === undefined || v === null ? null : JSON.stringify(v);

/** Append one change-history row with before/after snapshots. */
export async function recordHistory(
	svc: Svc,
	access: Pick<Access, 'collectionId' | 'userId'>,
	entityType: EntityType,
	entityId: string,
	action: HistoryAction,
	before: unknown,
	after: unknown
): Promise<void> {
	await svc.db
		.insertInto('history')
		.values({
			id: newId(),
			collection_id: access.collectionId,
			entity_type: entityType,
			entity_id: entityId,
			action,
			before: json(before),
			after: json(after),
			user_id: access.userId,
			at: nowIso(svc)
		})
		.execute();
}

export interface HistoryEntry extends Omit<Row<'history'>, 'before' | 'after'> {
	before: Record<string, unknown> | null;
	after: Record<string, unknown> | null;
	user_name: string | null;
}

export async function listHistory(
	svc: Svc,
	access: Access,
	opts: { entityType?: string; entityId?: string; limit?: number; before?: string } = {}
): Promise<HistoryEntry[]> {
	let q = svc.db
		.selectFrom('history as h')
		.leftJoin('users as u', 'u.id', 'h.user_id')
		.selectAll('h')
		.select('u.name as user_name')
		.where('h.collection_id', '=', access.collectionId);
	if (opts.entityType) q = q.where('h.entity_type', '=', opts.entityType);
	if (opts.entityId) q = q.where('h.entity_id', '=', opts.entityId);
	if (opts.before) q = q.where('h.at', '<', opts.before);
	const rows = await q
		.orderBy('h.at', 'desc')
		.orderBy('h.id', 'desc')
		.limit(opts.limit ?? 100)
		.execute();
	return rows.map((r) => ({
		...r,
		before: r.before ? (JSON.parse(r.before) as Record<string, unknown>) : null,
		after: r.after ? (JSON.parse(r.after) as Record<string, unknown>) : null
	}));
}
