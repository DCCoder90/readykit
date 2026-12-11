/**
 * Item-History `inspect` entries now carry the id of the inspection they record (D-112), so an
 * entry can open that inspection. Entries written before this get the id filled in by
 * linkInspectHistory (same collection and item, same date, result, notes and recount, recorded
 * together); an entry with no clear match stays unlinked. Data only, no schema change. Backups made
 * before this migration get the same links (BACKUP_UPGRADES['0006_history_inspection_ids']).
 */
import type { Kysely } from 'kysely';
import { linkInspectHistory } from '../../services/inspection-history-link.ts';

type Any = Kysely<any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- migrations are written against an untyped schema snapshot

export async function up(db: Any): Promise<void> {
	const history = await db
		.selectFrom('history')
		.select(['id', 'collection_id', 'entity_type', 'entity_id', 'action', 'after', 'at'])
		.where('action', '=', 'inspect')
		.where('entity_type', '=', 'item')
		.execute();
	if (!history.length) return;
	const inspections = await db
		.selectFrom('inspections')
		.select([
			'id',
			'collection_id',
			'item_id',
			'point_id',
			'performed_on',
			'result',
			'notes',
			'quantity_counted',
			'created_at'
		])
		.execute();
	const points = await db.selectFrom('inspection_points').select(['id', 'name']).execute();
	const links = linkInspectHistory(history, inspections, points);
	for (const [id, after] of links)
		await db.updateTable('history').set({ after }).where('id', '=', id).execute();
}
