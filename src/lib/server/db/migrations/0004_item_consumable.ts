/**
 * items.consumable (D-105): only consumable items can be used. Additive (integer 0/1, default 0),
 * then existing items get a best guess: a non-kit item is consumable when it is batched, has a
 * minimum stock or a rotation window, or has been used before. Backups made before this migration
 * get the same guess (BACKUP_UPGRADES['0004_item_consumable']).
 */
import { sql, type Kysely } from 'kysely';

type Any = Kysely<any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- migrations are written against an untyped schema snapshot

export async function up(db: Any): Promise<void> {
	await db.schema
		.alterTable('items')
		.addColumn('consumable', 'integer', (c) => c.notNull().defaultTo(0))
		.execute();
	await db
		.updateTable('items')
		.set({ consumable: 1 })
		.where('is_kit', '=', 0)
		.where((eb) =>
			eb.or([
				eb('tracking', '=', 'batched'),
				eb('min_quantity', 'is not', null),
				eb('rotate_window_days', 'is not', null),
				eb.exists(
					eb
						.selectFrom('usage')
						.select(sql`1`.as('one'))
						.whereRef('usage.item_id', '=', 'items.id')
				)
			])
		)
		.execute();
}
