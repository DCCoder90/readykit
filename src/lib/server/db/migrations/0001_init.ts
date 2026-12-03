/**
 * Initial schema. Portable types only: text, integer, double precision.
 * No dialect-specific SQL here (search indexes are created by the SearchProvider).
 */
import type { CreateTableBuilder, Kysely } from 'kysely';
import { UNIT_SEED } from '../units-seed';

type Any = Kysely<any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- migrations are written against an untyped schema snapshot

function stamps<T extends string, C extends string>(t: CreateTableBuilder<T, C>) {
	return t
		.addColumn('created_at', 'text', (c) => c.notNull())
		.addColumn('updated_at', 'text', (c) => c.notNull());
}

/** id, collection_id, created_at, updated_at, deleted_at */
function domain<T extends string, C extends string>(t: CreateTableBuilder<T, C>) {
	return stamps(
		t
			.addColumn('id', 'text', (c) => c.primaryKey())
			.addColumn('collection_id', 'text', (c) => c.notNull().references('collections.id'))
	).addColumn('deleted_at', 'text');
}

export async function up(db: Any): Promise<void> {
	// ---- auth (Better Auth) ----
	await stamps(
		db.schema
			.createTable('users')
			.addColumn('id', 'text', (c) => c.primaryKey())
			.addColumn('name', 'text', (c) => c.notNull())
			.addColumn('email', 'text', (c) => c.notNull().unique())
			.addColumn('email_verified', 'integer', (c) => c.notNull().defaultTo(0))
			.addColumn('image', 'text')
			.addColumn('unit_system', 'text', (c) => c.notNull().defaultTo('metric'))
			.addColumn('is_instance_admin', 'integer', (c) => c.notNull().defaultTo(0))
	).execute();

	await stamps(
		db.schema
			.createTable('sessions')
			.addColumn('id', 'text', (c) => c.primaryKey())
			.addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
			.addColumn('token', 'text', (c) => c.notNull().unique())
			.addColumn('expires_at', 'text', (c) => c.notNull())
			.addColumn('ip_address', 'text')
			.addColumn('user_agent', 'text')
	).execute();

	await stamps(
		db.schema
			.createTable('accounts')
			.addColumn('id', 'text', (c) => c.primaryKey())
			.addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
			.addColumn('account_id', 'text', (c) => c.notNull())
			.addColumn('provider_id', 'text', (c) => c.notNull())
			.addColumn('access_token', 'text')
			.addColumn('refresh_token', 'text')
			.addColumn('id_token', 'text')
			.addColumn('access_token_expires_at', 'text')
			.addColumn('refresh_token_expires_at', 'text')
			.addColumn('scope', 'text')
			.addColumn('password', 'text')
	).execute();
	await db.schema.createIndex('accounts_user').on('accounts').column('user_id').execute();

	await stamps(
		db.schema
			.createTable('verifications')
			.addColumn('id', 'text', (c) => c.primaryKey())
			.addColumn('identifier', 'text', (c) => c.notNull())
			.addColumn('value', 'text', (c) => c.notNull())
			.addColumn('expires_at', 'text', (c) => c.notNull())
	).execute();

	await db.schema
		.createTable('instance_settings')
		.addColumn('key', 'text', (c) => c.primaryKey())
		.addColumn('value', 'text', (c) => c.notNull())
		.addColumn('updated_at', 'text', (c) => c.notNull())
		.execute();

	// ---- collections ----
	await stamps(
		db.schema
			.createTable('collections')
			.addColumn('id', 'text', (c) => c.primaryKey())
			.addColumn('name', 'text', (c) => c.notNull())
			.addColumn('timezone', 'text', (c) => c.notNull().defaultTo('UTC'))
			.addColumn('default_unit_system', 'text', (c) => c.notNull().defaultTo('metric'))
			.addColumn('digest_time', 'text', (c) => c.notNull().defaultTo('07:00'))
			.addColumn('digest_days', 'integer', (c) => c.notNull().defaultTo(14))
			.addColumn('last_digest_on', 'text')
	)
		.addColumn('deleted_at', 'text')
		.execute();

	await stamps(
		db.schema
			.createTable('memberships')
			.addColumn('id', 'text', (c) => c.primaryKey())
			.addColumn('collection_id', 'text', (c) => c.notNull().references('collections.id'))
			.addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
			.addColumn('role', 'text', (c) => c.notNull())
	)
		.addUniqueConstraint('memberships_unique', ['collection_id', 'user_id'])
		.execute();

	// ---- inventory ----
	await domain(db.schema.createTable('locations'))
		.addColumn('parent_id', 'text', (c) => c.references('locations.id'))
		.addColumn('name', 'text', (c) => c.notNull())
		.addColumn('kind', 'text', (c) => c.notNull().defaultTo('area'))
		.addColumn('description', 'text')
		.addColumn('label_slug', 'text', (c) => c.notNull().unique())
		.execute();
	await db.schema
		.createIndex('locations_coll')
		.on('locations')
		.columns(['collection_id', 'parent_id'])
		.execute();

	for (const name of ['categories', 'tags']) {
		await domain(db.schema.createTable(name))
			.addColumn('name', 'text', (c) => c.notNull())
			.addColumn('color', 'text')
			.execute();
	}

	await domain(db.schema.createTable('kit_templates'))
		.addColumn('name', 'text', (c) => c.notNull())
		.addColumn('description', 'text')
		.execute();

	await domain(db.schema.createTable('items'))
		.addColumn('name', 'text', (c) => c.notNull())
		.addColumn('purpose', 'text')
		.addColumn('notes', 'text')
		.addColumn('category_id', 'text', (c) => c.references('categories.id'))
		.addColumn('location_id', 'text', (c) => c.references('locations.id'))
		.addColumn('parent_item_id', 'text', (c) => c.references('items.id'))
		.addColumn('unit', 'text', (c) => c.notNull().defaultTo('ea'))
		.addColumn('size_amount', 'double precision')
		.addColumn('size_unit', 'text')
		.addColumn('tracking', 'text', (c) => c.notNull().defaultTo('simple'))
		.addColumn('quantity', 'double precision', (c) => c.notNull().defaultTo(0))
		.addColumn('min_quantity', 'double precision')
		.addColumn('rotate_window_days', 'integer')
		.addColumn('status', 'text', (c) => c.notNull().defaultTo('active'))
		.addColumn('restock_flag', 'integer', (c) => c.notNull().defaultTo(0))
		.addColumn('restock_reason', 'text')
		.addColumn('needs_first_test', 'integer', (c) => c.notNull().defaultTo(0))
		.addColumn('is_kit', 'integer', (c) => c.notNull().defaultTo(0))
		.addColumn('kit_template_id', 'text', (c) => c.references('kit_templates.id'))
		.execute();
	await db.schema
		.createIndex('items_coll_loc')
		.on('items')
		.columns(['collection_id', 'location_id'])
		.execute();
	await db.schema.createIndex('items_parent').on('items').column('parent_item_id').execute();

	await db.schema
		.createTable('item_tags')
		.addColumn('collection_id', 'text', (c) => c.notNull().references('collections.id'))
		.addColumn('item_id', 'text', (c) => c.notNull().references('items.id'))
		.addColumn('tag_id', 'text', (c) => c.notNull().references('tags.id'))
		.addPrimaryKeyConstraint('item_tags_pk', ['item_id', 'tag_id'])
		.execute();

	await domain(db.schema.createTable('batches'))
		.addColumn('item_id', 'text', (c) => c.notNull().references('items.id'))
		.addColumn('quantity', 'double precision', (c) => c.notNull().defaultTo(0))
		.addColumn('acquired_on', 'text')
		.addColumn('acquired_precision', 'text', (c) => c.notNull().defaultTo('day'))
		.addColumn('printed_expiry', 'text')
		.addColumn('estimated_expiry', 'text')
		.addColumn('opened_on', 'text')
		.addColumn('price', 'double precision')
		.addColumn('currency', 'text')
		.addColumn('vendor', 'text')
		.addColumn('notes', 'text')
		.execute();
	await db.schema.createIndex('batches_item').on('batches').column('item_id').execute();

	await domain(db.schema.createTable('kit_template_lines'))
		.addColumn('template_id', 'text', (c) => c.notNull().references('kit_templates.id'))
		.addColumn('label', 'text', (c) => c.notNull())
		.addColumn('required_qty', 'double precision', (c) => c.notNull().defaultTo(1))
		.addColumn('match', 'text', (c) => c.notNull())
		.addColumn('sort_order', 'integer', (c) => c.notNull().defaultTo(0))
		.execute();

	await domain(db.schema.createTable('inspection_points'))
		.addColumn('item_id', 'text', (c) => c.notNull().references('items.id'))
		.addColumn('name', 'text', (c) => c.notNull())
		.addColumn('checklist', 'text')
		.addColumn('interval_value', 'integer')
		.addColumn('interval_unit', 'text')
		.addColumn('cap_at_expiry', 'integer', (c) => c.notNull().defaultTo(0))
		.addColumn('next_due', 'text')
		.addColumn('last_done_on', 'text')
		.execute();
	await db.schema.createIndex('points_item').on('inspection_points').column('item_id').execute();
	await db.schema
		.createIndex('points_due')
		.on('inspection_points')
		.columns(['collection_id', 'next_due'])
		.execute();

	await domain(db.schema.createTable('inspections'))
		.addColumn('point_id', 'text', (c) => c.notNull().references('inspection_points.id'))
		.addColumn('item_id', 'text', (c) => c.notNull().references('items.id'))
		.addColumn('performed_on', 'text', (c) => c.notNull())
		.addColumn('performed_by', 'text', (c) => c.references('users.id').onDelete('set null'))
		.addColumn('result', 'text', (c) => c.notNull())
		.addColumn('notes', 'text')
		.addColumn('quantity_counted', 'double precision')
		.execute();
	await db.schema.createIndex('inspections_point').on('inspections').column('point_id').execute();

	await domain(db.schema.createTable('usage'))
		.addColumn('item_id', 'text', (c) => c.notNull().references('items.id'))
		.addColumn('batch_id', 'text', (c) => c.references('batches.id'))
		.addColumn('quantity', 'double precision', (c) => c.notNull())
		.addColumn('reason', 'text', (c) => c.notNull())
		.addColumn('note', 'text')
		.addColumn('at', 'text', (c) => c.notNull())
		.addColumn('user_id', 'text', (c) => c.references('users.id').onDelete('set null'))
		.execute();
	await db.schema.createIndex('usage_item').on('usage').column('item_id').execute();

	await domain(db.schema.createTable('item_barcodes'))
		.addColumn('item_id', 'text', (c) => c.notNull().references('items.id'))
		.addColumn('code', 'text', (c) => c.notNull())
		.addColumn('symbology', 'text')
		.execute();
	await db.schema
		.createIndex('barcodes_code')
		.on('item_barcodes')
		.columns(['collection_id', 'code'])
		.execute();

	await db.schema
		.createTable('units')
		.addColumn('code', 'text', (c) => c.primaryKey())
		.addColumn('dimension', 'text', (c) => c.notNull())
		.addColumn('to_base', 'double precision', (c) => c.notNull())
		.addColumn('system', 'text', (c) => c.notNull())
		.execute();
	await db
		.insertInto('units')
		.values(UNIT_SEED.map((u) => ({ ...u })))
		.execute();

	await domain(db.schema.createTable('groups'))
		.addColumn('name', 'text', (c) => c.notNull())
		.addColumn('description', 'text')
		.addColumn('display_unit', 'text', (c) => c.notNull().references('units.code'))
		.addColumn('membership', 'text', (c) => c.notNull().defaultTo('manual'))
		.addColumn('rule', 'text')
		.addColumn('target_amount', 'double precision')
		.addColumn('daily_need', 'double precision')
		.addColumn('pinned', 'integer', (c) => c.notNull().defaultTo(0))
		.execute();

	await db.schema
		.createTable('group_members')
		.addColumn('collection_id', 'text', (c) => c.notNull().references('collections.id'))
		.addColumn('group_id', 'text', (c) => c.notNull().references('groups.id'))
		.addColumn('item_id', 'text', (c) => c.notNull().references('items.id'))
		.addPrimaryKeyConstraint('group_members_pk', ['group_id', 'item_id'])
		.execute();

	await domain(db.schema.createTable('attachments'))
		.addColumn('owner_type', 'text', (c) => c.notNull())
		.addColumn('owner_id', 'text', (c) => c.notNull())
		.addColumn('kind', 'text', (c) => c.notNull().defaultTo('other'))
		.addColumn('filename', 'text', (c) => c.notNull())
		.addColumn('mime', 'text', (c) => c.notNull())
		.addColumn('size', 'integer', (c) => c.notNull())
		.addColumn('sha256', 'text', (c) => c.notNull())
		.addColumn('storage_key', 'text', (c) => c.notNull())
		.addColumn('thumb_key', 'text')
		.addColumn('caption', 'text')
		.addColumn('is_primary', 'integer', (c) => c.notNull().defaultTo(0))
		.addColumn('available_offline', 'integer', (c) => c.notNull().defaultTo(0))
		.execute();
	await db.schema
		.createIndex('attachments_owner')
		.on('attachments')
		.columns(['owner_type', 'owner_id'])
		.execute();

	await domain(db.schema.createTable('shopping_list'))
		.addColumn('item_id', 'text', (c) => c.references('items.id'))
		.addColumn('text', 'text', (c) => c.notNull())
		.addColumn('quantity', 'double precision')
		.addColumn('reason', 'text')
		.addColumn('source', 'text', (c) => c.notNull().defaultTo('manual'))
		.addColumn('status', 'text', (c) => c.notNull().defaultTo('open'))
		.execute();

	await db.schema
		.createTable('history')
		.addColumn('id', 'text', (c) => c.primaryKey())
		.addColumn('collection_id', 'text', (c) => c.notNull().references('collections.id'))
		.addColumn('entity_type', 'text', (c) => c.notNull())
		.addColumn('entity_id', 'text', (c) => c.notNull())
		.addColumn('action', 'text', (c) => c.notNull())
		.addColumn('before', 'text')
		.addColumn('after', 'text')
		.addColumn('user_id', 'text', (c) => c.references('users.id').onDelete('set null'))
		.addColumn('at', 'text', (c) => c.notNull())
		.execute();
	await db.schema
		.createIndex('history_entity')
		.on('history')
		.columns(['entity_type', 'entity_id'])
		.execute();
	await db.schema
		.createIndex('history_coll_at')
		.on('history')
		.columns(['collection_id', 'at'])
		.execute();

	await domain(db.schema.createTable('notifiers'))
		.addColumn('type', 'text', (c) => c.notNull())
		.addColumn('name', 'text', (c) => c.notNull())
		.addColumn('config', 'text', (c) => c.notNull())
		.addColumn('lead_days', 'integer', (c) => c.notNull().defaultTo(7))
		.addColumn('enabled', 'integer', (c) => c.notNull().defaultTo(1))
		.addColumn('last_sent_at', 'text')
		.addColumn('last_error', 'text')
		.execute();

	await db.schema
		.createTable('api_tokens')
		.addColumn('id', 'text', (c) => c.primaryKey())
		.addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
		.addColumn('collection_id', 'text', (c) => c.notNull().references('collections.id'))
		.addColumn('name', 'text', (c) => c.notNull())
		.addColumn('token_hash', 'text', (c) => c.notNull().unique())
		.addColumn('scope', 'text', (c) => c.notNull())
		.addColumn('last_used_at', 'text')
		.addColumn('created_at', 'text', (c) => c.notNull())
		.addColumn('revoked_at', 'text')
		.execute();

	await db.schema
		.createTable('search_documents')
		.addColumn('item_id', 'text', (c) => c.primaryKey().references('items.id'))
		.addColumn('collection_id', 'text', (c) => c.notNull().references('collections.id'))
		.addColumn('body', 'text', (c) => c.notNull())
		.addColumn('updated_at', 'text', (c) => c.notNull())
		.execute();
}

export function down(): Promise<void> {
	return Promise.reject(
		new Error('readykit migrations are forward-only; restore a backup instead')
	);
}
