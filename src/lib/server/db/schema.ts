/**
 * Kysely table types. Portable storage rules (see docs/developer/decisions.md):
 * - dates are ISO `YYYY-MM-DD` text, timestamps ISO-8601 UTC text
 * - ids are UUIDv7 text
 * - booleans are INTEGER 0/1
 * - decimals are `double precision`, rounded in services (see #lib/server/services/qty)
 * - JSON is stored as text
 */
import type { ColumnType, Insertable, Selectable, Updateable } from 'kysely';

/** 0 | 1 boolean stored as INTEGER on both dialects. */
export type Bool = number;

interface Stamps {
	created_at: string;
	updated_at: string;
}
interface Domain extends Stamps {
	id: string;
	collection_id: string;
	deleted_at: string | null;
}

// ---------- auth (Better Auth models, mapped to snake_case) ----------
export interface UsersTable extends Stamps {
	id: string;
	name: string;
	email: string;
	email_verified: Bool;
	image: string | null;
	unit_system: 'metric' | 'imperial';
	is_instance_admin: Bool;
	/** JSON text of per-user UI preferences (see #lib/prefs.ts); '{}' means all defaults. */
	prefs: ColumnType<string, string | undefined, string>;
}
export interface SessionsTable extends Stamps {
	id: string;
	user_id: string;
	token: string;
	expires_at: string;
	ip_address: string | null;
	user_agent: string | null;
}
export interface AccountsTable extends Stamps {
	id: string;
	user_id: string;
	account_id: string;
	provider_id: string;
	access_token: string | null;
	refresh_token: string | null;
	id_token: string | null;
	access_token_expires_at: string | null;
	refresh_token_expires_at: string | null;
	scope: string | null;
	password: string | null;
}
export interface VerificationsTable extends Stamps {
	id: string;
	identifier: string;
	value: string;
	expires_at: string;
}

// ---------- instance ----------
export interface InstanceSettingsTable {
	key: string;
	value: string;
	updated_at: string;
}

// ---------- collections ----------
export type Role = 'owner' | 'editor' | 'viewer';
export type UnitSystem = 'metric' | 'imperial';

export interface CollectionsTable extends Stamps {
	id: string;
	name: string;
	timezone: string;
	default_unit_system: UnitSystem;
	digest_time: string;
	digest_days: number;
	last_digest_on: string | null;
	deleted_at: string | null;
}
export interface MembershipsTable extends Stamps {
	id: string;
	collection_id: string;
	user_id: string;
	role: Role;
}

// ---------- inventory ----------
export type LocationKind = 'area' | 'room' | 'container';
export interface LocationsTable extends Domain {
	parent_id: string | null;
	name: string;
	kind: LocationKind;
	description: string | null;
	label_slug: string;
}
export interface CategoriesTable extends Domain {
	name: string;
	color: string | null;
}
export interface TagsTable extends Domain {
	name: string;
	color: string | null;
}
export interface ItemTagsTable {
	collection_id: string;
	item_id: string;
	tag_id: string;
}

export type Tracking = 'simple' | 'batched';
export type ItemStatus = 'active' | 'on_order' | 'retired';
export interface ItemsTable extends Domain {
	name: string;
	purpose: string | null;
	notes: string | null;
	category_id: string | null;
	location_id: string | null;
	parent_item_id: string | null;
	unit: string;
	size_amount: number | null;
	size_unit: string | null;
	tracking: Tracking;
	quantity: number;
	min_quantity: number | null;
	rotate_window_days: number | null;
	status: ItemStatus;
	restock_flag: Bool;
	restock_reason: string | null;
	needs_first_test: Bool;
	is_kit: Bool;
	kit_template_id: string | null;
	/** only consumable items can be used (D-105); kits never are */
	consumable: ColumnType<Bool, Bool | undefined, Bool>;
}

export type DatePrecision = 'day' | 'month' | 'year';
export interface BatchesTable extends Domain {
	item_id: string;
	quantity: number;
	acquired_on: string | null;
	acquired_precision: DatePrecision;
	printed_expiry: string | null;
	estimated_expiry: string | null;
	opened_on: string | null;
	price: number | null;
	currency: string | null;
	vendor: string | null;
	notes: string | null;
}

export interface KitTemplatesTable extends Domain {
	name: string;
	description: string | null;
}
export interface KitTemplateLinesTable extends Domain {
	template_id: string;
	label: string;
	required_qty: number;
	/** JSON MatchRule */
	match: string;
	sort_order: number;
}

export type IntervalUnit = 'days' | 'months' | 'years';
export interface InspectionPointsTable extends Domain {
	item_id: string;
	name: string;
	checklist: string | null;
	interval_value: number | null;
	interval_unit: IntervalUnit | null;
	cap_at_expiry: Bool;
	next_due: string | null;
	last_done_on: string | null;
}
export type InspectionResult = 'ok' | 'attention' | 'failed';
export interface InspectionsTable extends Domain {
	point_id: string;
	item_id: string;
	performed_on: string;
	performed_by: string | null;
	result: InspectionResult;
	notes: string | null;
	quantity_counted: number | null;
}

export type UsageReason =
	'trip' | 'rotation' | 'expired_disposed' | 'damaged' | 'given_away' | 'other';
export interface UsageTable extends Domain {
	item_id: string;
	batch_id: string | null;
	quantity: number;
	reason: UsageReason;
	note: string | null;
	at: string;
	user_id: string | null;
}

export interface ItemBarcodesTable extends Domain {
	item_id: string;
	code: string;
	symbology: string | null;
}

export type Dimension = 'volume' | 'mass' | 'count' | 'length' | 'energy';
export interface UnitsTable {
	code: string;
	dimension: Dimension;
	to_base: number;
	system: 'metric' | 'imperial' | 'both';
}

export interface GroupsTable extends Domain {
	name: string;
	description: string | null;
	display_unit: string;
	membership: 'manual' | 'rule';
	/** JSON MatchRule, when membership = rule */
	rule: string | null;
	target_amount: number | null;
	daily_need: number | null;
	pinned: Bool;
}
export interface GroupMembersTable {
	collection_id: string;
	group_id: string;
	item_id: string;
}

export type OwnerType = 'item' | 'location' | 'inspection' | 'batch' | 'kit';
export type AttachmentKind = 'photo' | 'manual' | 'receipt' | 'other';
export interface AttachmentsTable extends Domain {
	owner_type: OwnerType;
	owner_id: string;
	kind: AttachmentKind;
	filename: string;
	mime: string;
	size: number;
	sha256: string;
	storage_key: string;
	thumb_key: string | null;
	caption: string | null;
	is_primary: Bool;
	available_offline: Bool;
}

export interface ShoppingListTable extends Domain {
	item_id: string | null;
	text: string;
	quantity: number | null;
	reason: string | null;
	source: 'auto' | 'manual';
	status: 'open' | 'bought' | 'dismissed';
}

export type HistoryAction =
	'create' | 'update' | 'delete' | 'restore' | 'use' | 'inspect' | 'move' | 'purge';
export interface HistoryTable {
	id: string;
	collection_id: string;
	entity_type: string;
	entity_id: string;
	action: HistoryAction;
	before: string | null;
	after: string | null;
	user_id: string | null;
	at: string;
}

export type NotifierType = 'webhook' | 'ntfy' | 'apprise';
export interface NotifiersTable extends Domain {
	type: NotifierType;
	name: string;
	/** JSON, shape depends on type */
	config: string;
	lead_days: number;
	enabled: Bool;
	last_sent_at: string | null;
	last_error: string | null;
}

export type TokenScope = 'read' | 'write' | 'ical';
export interface ApiTokensTable {
	id: string;
	user_id: string;
	/** null = an account-wide key, usable in every collection its owner belongs to (D-107) */
	collection_id: string | null;
	name: string;
	token_hash: string;
	scope: TokenScope;
	last_used_at: string | null;
	created_at: string;
	revoked_at: string | null;
}

/** Search index rows (portable); dialect-specific indexes live in the search providers. */
export interface SearchDocumentsTable {
	item_id: string;
	collection_id: string;
	body: string;
	updated_at: string;
}

/** A person's named items-list query in one collection (personal UI state: no trash, no history). */
export interface SavedViewsTable extends Stamps {
	id: string;
	collection_id: string;
	user_id: string;
	name: string;
	/** canonical query string, without '?' ('' = the unfiltered list) */
	query: string;
	position: number;
}

export interface DB {
	users: UsersTable;
	sessions: SessionsTable;
	accounts: AccountsTable;
	verifications: VerificationsTable;
	instance_settings: InstanceSettingsTable;
	collections: CollectionsTable;
	memberships: MembershipsTable;
	locations: LocationsTable;
	categories: CategoriesTable;
	tags: TagsTable;
	item_tags: ItemTagsTable;
	items: ItemsTable;
	batches: BatchesTable;
	kit_templates: KitTemplatesTable;
	kit_template_lines: KitTemplateLinesTable;
	inspection_points: InspectionPointsTable;
	inspections: InspectionsTable;
	usage: UsageTable;
	item_barcodes: ItemBarcodesTable;
	units: UnitsTable;
	groups: GroupsTable;
	group_members: GroupMembersTable;
	attachments: AttachmentsTable;
	shopping_list: ShoppingListTable;
	history: HistoryTable;
	notifiers: NotifiersTable;
	api_tokens: ApiTokensTable;
	search_documents: SearchDocumentsTable;
	saved_views: SavedViewsTable;
}

export type Row<T extends keyof DB> = Selectable<DB[T]>;
export type NewRow<T extends keyof DB> = Insertable<DB[T]>;
export type RowPatch<T extends keyof DB> = Updateable<DB[T]>;
export type { ColumnType };
