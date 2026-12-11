/**
 * Links item-History `inspect` entries recorded before they carried an `inspection_id` to the
 * inspection they describe (D-112). Pure: shared by migration 0006 and the backup upgrader, so a
 * live database and a restored old backup get the same answer.
 *
 * An entry and an inspection match when they are in the same collection, for the same item, and
 * the entry's snapshot agrees with the inspection on date, result, notes and recount. The point
 * name must match too when any candidate's point still has that name (a point renamed since keeps
 * matching on the rest). Both rows are written in one transaction, so among those candidates the
 * inspection recorded at or just before the entry (within a minute) is taken; each inspection is
 * linked to at most one entry. An entry with no such candidate stays unlinked.
 */

type Value = string | number | null;
type Row = Record<string, Value>;

export interface HistoryRowIn {
	id: Value;
	collection_id: Value;
	entity_type: Value;
	entity_id: Value;
	action: Value;
	after: Value;
	at: Value;
}

export interface InspectionRowIn {
	id: Value;
	collection_id: Value;
	item_id: Value;
	point_id: Value;
	performed_on: Value;
	result: Value;
	notes: Value;
	quantity_counted: Value;
	created_at: Value;
}

export interface PointRowIn {
	id: Value;
	name: Value;
}

/** How far before its History entry an inspection may have been recorded and still match. */
export const LINK_WINDOW_MS = 60_000;

const num = (v: unknown): number | null =>
	v === null || v === undefined || v === '' ? null : Number(v);

/** History id → the entry's new `after` JSON text, for every entry that could be linked. */
export function linkInspectHistory(
	history: readonly HistoryRowIn[],
	inspections: readonly InspectionRowIn[],
	points: readonly PointRowIn[]
): Map<string, string> {
	const pointName = new Map(points.map((p) => [String(p.id), p.name]));
	const byItem = new Map<string, InspectionRowIn[]>();
	for (const x of inspections) {
		const key = `${x.collection_id}|${x.item_id}`;
		const list = byItem.get(key);
		if (list) list.push(x);
		else byItem.set(key, [x]);
	}

	const entries = history
		.filter(
			(h) => h.action === 'inspect' && h.entity_type === 'item' && typeof h.after === 'string'
		)
		.map((h) => {
			try {
				return { h, after: JSON.parse(h.after as string) as Record<string, unknown> };
			} catch {
				return null;
			}
		})
		.filter((e): e is { h: HistoryRowIn; after: Record<string, unknown> } => e !== null);

	// already-linked entries keep their inspection out of the pool
	const used = new Set(
		entries.map((e) => e.after.inspection_id).filter((id): id is string => typeof id === 'string')
	);

	const out = new Map<string, string>();
	const pending = entries
		.filter((e) => typeof e.after.inspection_id !== 'string')
		.sort(
			(a, b) =>
				String(a.h.at).localeCompare(String(b.h.at)) || String(a.h.id).localeCompare(String(b.h.id))
		);

	for (const { h, after } of pending) {
		const at = Date.parse(String(h.at));
		if (Number.isNaN(at)) continue;
		let candidates = (byItem.get(`${h.collection_id}|${h.entity_id}`) ?? []).filter((x) => {
			if (used.has(String(x.id))) return false;
			if (x.performed_on !== after.performed_on || x.result !== after.result) return false;
			if ((x.notes ?? null) !== (after.notes ?? null)) return false;
			if (num(x.quantity_counted) !== num(after.quantity_counted)) return false;
			const created = Date.parse(String(x.created_at));
			return created <= at && at - created <= LINK_WINDOW_MS;
		});
		const sameName = candidates.filter((x) => pointName.get(String(x.point_id)) === after.point);
		if (sameName.length) candidates = sameName;
		if (!candidates.length) continue;
		candidates.sort(
			(a, b) =>
				Date.parse(String(b.created_at)) - Date.parse(String(a.created_at)) ||
				String(a.id).localeCompare(String(b.id))
		);
		const pick = candidates[0];
		used.add(String(pick.id));
		out.set(String(h.id), JSON.stringify({ inspection_id: pick.id, ...after }));
	}
	return out;
}

/** {@link linkInspectHistory} applied to backup rows: the `history` rows with links filled in. */
export function linkHistoryRows<T extends Row>(
	history: T[],
	inspections: readonly Row[],
	points: readonly Row[]
): T[] {
	const links = linkInspectHistory(
		history as unknown as HistoryRowIn[],
		inspections as unknown as InspectionRowIn[],
		points as unknown as PointRowIn[]
	);
	if (!links.size) return history;
	return history.map((h) => {
		const after = links.get(String(h.id));
		return after === undefined ? h : { ...h, after };
	});
}
