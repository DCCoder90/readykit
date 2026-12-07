/**
 * The read-only offline snapshot (PLAN › Offline). Built by the server (`services/snapshot.ts`),
 * stored in IndexedDB by the browser and rendered by the /offline page. Shared types only.
 */
export const SNAPSHOT_VERSION = 1;

export interface Amount {
	amount: number;
	unit: string;
}

export interface SnapshotItem {
	id: string;
	name: string;
	purpose: string | null;
	notes: string | null;
	category: string | null;
	tags: string[];
	location_id: string | null;
	parent_item_id: string | null;
	unit: string;
	tracking: 'simple' | 'batched';
	qty: number;
	min_quantity: number | null;
	status: 'active' | 'on_order' | 'retired';
	is_kit: boolean;
	restock_flag: boolean;
	needs_first_test: boolean;
	/** quantity × size in the viewer's system, when measurable */
	total: Amount | null;
}

export interface SnapshotCollection {
	id: string;
	name: string;
	timezone: string;
	role: 'owner' | 'editor' | 'viewer';
	soon_days: number;
	locations: {
		id: string;
		name: string;
		parent_id: string | null;
		description: string | null;
		label_slug: string;
	}[];
	items: SnapshotItem[];
	batches: {
		id: string;
		item_id: string;
		quantity: number;
		effective_expiry: string | null;
		vendor: string | null;
	}[];
	points: {
		id: string;
		item_id: string;
		name: string;
		checklist: string | null;
		interval_value: number | null;
		interval_unit: 'days' | 'months' | 'years' | null;
		next_due: string | null;
		last_done_on: string | null;
	}[];
	kits: {
		item_id: string;
		status: 'expired' | 'incomplete' | 'due' | 'ok';
		template: string | null;
		lines: { label: string; have: number; required: number; met: boolean }[];
		/** contents below their minimum (D-110); absent in snapshots saved before 0.7.0 */
		short?: { name: string; have: number; min: number }[];
	}[];
	groups: {
		id: string;
		name: string;
		pinned: boolean;
		total: Amount;
		target: Amount | null;
		progress: number | null;
		days_of_supply: number | null;
		members: { item_id: string; name: string; amount: number; unit: string }[];
	}[];
	shopping: {
		id: string;
		text: string;
		quantity: number | null;
		unit: string | null;
		reason: string | null;
	}[];
	/** only attachments marked "available offline"; `url` is cached as a file by the browser */
	attachments: {
		id: string;
		owner_type: string;
		owner_id: string;
		kind: string;
		filename: string;
		mime: string;
		size: number;
		caption: string | null;
		url: string;
	}[];
}

export interface Snapshot {
	version: number;
	generated_at: string;
	user: { id: string; name: string; unit_system: 'metric' | 'imperial' };
	collections: SnapshotCollection[];
}
