/**
 * Dashboard lists (PLAN › Screens › Dashboard). Everything time-relative is evaluated here, at read
 * time, against the collection's today.
 */
import { assertRead, type Access, type Svc } from './context.ts';
import { effectiveExpiry } from './batches.ts';
import { quantities } from './items.ts';
import { addDays } from './time.ts';
import { todayIn } from './time.ts';
import { dueState, type DueState } from './due.ts';
import { allKitStatuses, type KitState } from './kits.ts';
import { allGroupTotals, type GroupTotals } from './groups.ts';

export interface DueRow {
	point_id: string;
	point_name: string;
	item_id: string;
	item_name: string;
	next_due: string;
	state: DueState;
}

export interface ExpiryRow {
	batch_id: string;
	item_id: string;
	item_name: string;
	quantity: number;
	unit: string;
	effective_expiry: string;
	expired: boolean;
	/** only consumable items can be used (D-105) */
	consumable: boolean;
}

export interface RestockRow {
	id: string;
	name: string;
	reason: 'flag' | 'below_min';
	note: string | null;
	qty: number;
	min_quantity: number | null;
	unit: string;
}

export interface Dashboard {
	today: string;
	soonDays: number;
	overdue: DueRow[];
	dueSoon: DueRow[];
	expiring: ExpiryRow[];
	rotateSoon: ExpiryRow[];
	restock: RestockRow[];
	needsFirstTest: { id: string; name: string }[];
	/** kits whose status is not ok, worst first */
	kits: { id: string; name: string; status: KitState }[];
	/** pinned groups with their totals */
	groups: (Pick<GroupTotals, 'total' | 'target' | 'progress' | 'days_of_supply'> & {
		id: string;
		name: string;
	})[];
}

/** A live batch (quantity > 0, on a live non-retired item) that has an effective expiry. */
export interface DatedBatch {
	batch_id: string;
	item_id: string;
	item_name: string;
	quantity: number;
	unit: string;
	rotate_window_days: number | null;
	/** only consumable items can be used (D-105) */
	consumable: boolean;
	effective_expiry: string;
}

/** Live batches with an effective expiry, soonest first (shared by the dashboard and metrics). */
export async function datedBatches(svc: Svc, collectionId: string): Promise<DatedBatch[]> {
	const batches = await svc.db
		.selectFrom('batches as b')
		.innerJoin('items as i', 'i.id', 'b.item_id')
		.select([
			'b.id as batch_id',
			'i.id as item_id',
			'i.name as item_name',
			'b.quantity',
			'i.unit',
			'b.printed_expiry',
			'b.estimated_expiry',
			'i.rotate_window_days',
			'i.consumable'
		])
		.where('b.collection_id', '=', collectionId)
		.where('b.deleted_at', 'is', null)
		.where('b.quantity', '>', 0)
		.where('i.deleted_at', 'is', null)
		.where('i.status', '!=', 'retired')
		.execute();
	return batches
		.map((b) => ({
			batch_id: b.batch_id,
			item_id: b.item_id,
			item_name: b.item_name,
			quantity: b.quantity,
			unit: b.unit,
			rotate_window_days: b.rotate_window_days,
			consumable: !!b.consumable,
			effective_expiry: effectiveExpiry(b)
		}))
		.filter((b): b is DatedBatch => b.effective_expiry !== null)
		.sort(
			(a, b) =>
				a.effective_expiry.localeCompare(b.effective_expiry) ||
				a.item_name.localeCompare(b.item_name)
		);
}

const KIT_ORDER: Record<KitState, number> = { expired: 0, incomplete: 1, due: 2, ok: 3 };

/** The collection's today and its "due soon" window (`soonDays` overrides `digest_days`). */
async function soonWindow(
	svc: Svc,
	access: Access,
	soonDays?: number
): Promise<{ today: string; soonDays: number; horizon: string }> {
	const today = todayIn(access.timezone, svc.now());
	const coll = await svc.db
		.selectFrom('collections')
		.select('digest_days')
		.where('id', '=', access.collectionId)
		.executeTakeFirstOrThrow();
	const days = soonDays ?? coll.digest_days;
	return { today, soonDays: days, horizon: addDays(today, days) };
}

/** Inspection points due by the horizon on live, non-retired items, soonest first. */
async function duePoints(
	svc: Svc,
	c: string,
	w: { today: string; soonDays: number; horizon: string }
): Promise<DueRow[]> {
	const points = await svc.db
		.selectFrom('inspection_points as p')
		.innerJoin('items as i', 'i.id', 'p.item_id')
		.select([
			'p.id as point_id',
			'p.name as point_name',
			'i.id as item_id',
			'i.name as item_name',
			'p.next_due'
		])
		.where('p.collection_id', '=', c)
		.where('p.deleted_at', 'is', null)
		.where('i.deleted_at', 'is', null)
		.where('i.status', '!=', 'retired')
		.where('p.next_due', 'is not', null)
		.where('p.next_due', '<=', w.horizon)
		.orderBy('p.next_due')
		.orderBy('i.name')
		.execute();
	return points.map((p) => ({
		...p,
		next_due: p.next_due as string,
		state: dueState(p.next_due, w.today, w.soonDays)
	}));
}

const isOverdue = (d: DueRow) => d.state === 'overdue';
const isDueSoon = (d: DueRow) => d.state === 'due' || d.state === 'soon';

/** Live, non-retired items (by name) with the restock rows: flagged, or below their minimum. */
async function restockScan(svc: Svc, c: string) {
	const items = await svc.db
		.selectFrom('items')
		.select([
			'id',
			'name',
			'tracking',
			'quantity',
			'min_quantity',
			'restock_flag',
			'restock_reason',
			'needs_first_test',
			'unit'
		])
		.where('collection_id', '=', c)
		.where('deleted_at', 'is', null)
		.where('status', '!=', 'retired')
		.orderBy('name')
		.execute();
	const qty = await quantities(svc, items);
	const restock: RestockRow[] = [];
	for (const i of items) {
		const q = qty.get(i.id) ?? 0;
		if (i.restock_flag)
			restock.push({
				id: i.id,
				name: i.name,
				reason: 'flag',
				note: i.restock_reason,
				qty: q,
				min_quantity: i.min_quantity,
				unit: i.unit
			});
		else if (i.min_quantity !== null && q < i.min_quantity)
			restock.push({
				id: i.id,
				name: i.name,
				reason: 'below_min',
				note: null,
				qty: q,
				min_quantity: i.min_quantity,
				unit: i.unit
			});
	}
	return { items, restock };
}

export type AttentionKind = 'overdue' | 'due_soon' | 'expiring' | 'expired' | 'restock';

/**
 * Ids of the items on one of the dashboard's attention lists, by the same rules as `dashboard()`:
 * overdue / due soon (an inspection point), expiring (a batch expiring within the window, or
 * already expired), expired (a batch past its expiry), restock (flagged or below minimum).
 */
export async function attentionItemIds(
	svc: Svc,
	access: Access,
	kind: AttentionKind
): Promise<Set<string>> {
	assertRead(access);
	const c = access.collectionId;
	const w = await soonWindow(svc, access);
	if (kind === 'overdue' || kind === 'due_soon') {
		const due = await duePoints(svc, c, w);
		return new Set(due.filter(kind === 'overdue' ? isOverdue : isDueSoon).map((d) => d.item_id));
	}
	if (kind === 'restock') return new Set((await restockScan(svc, c)).restock.map((r) => r.id));
	const limit = kind === 'expired' ? (d: string) => d < w.today : (d: string) => d <= w.horizon;
	return new Set(
		(await datedBatches(svc, c)).filter((b) => limit(b.effective_expiry)).map((b) => b.item_id)
	);
}

/** `soonDays` overrides the collection's "due soon" window (a notifier's lead days). */
export async function dashboard(
	svc: Svc,
	access: Access,
	opts: { soonDays?: number } = {}
): Promise<Dashboard> {
	assertRead(access);
	const c = access.collectionId;
	const w = await soonWindow(svc, access, opts.soonDays);
	const { today, soonDays, horizon } = w;
	const due = await duePoints(svc, c, w);

	const dated = await datedBatches(svc, c);
	const view = (b: DatedBatch): ExpiryRow => ({
		batch_id: b.batch_id,
		item_id: b.item_id,
		item_name: b.item_name,
		quantity: b.quantity,
		unit: b.unit,
		effective_expiry: b.effective_expiry,
		expired: b.effective_expiry < today,
		consumable: b.consumable
	});

	const { items, restock } = await restockScan(svc, c);

	return {
		today,
		soonDays,
		overdue: due.filter(isOverdue),
		dueSoon: due.filter(isDueSoon),
		expiring: dated.filter((b) => b.effective_expiry <= horizon).map(view),
		rotateSoon: dated
			.filter(
				(b) =>
					b.rotate_window_days !== null &&
					b.effective_expiry >= today &&
					b.effective_expiry <= addDays(today, b.rotate_window_days)
			)
			.map(view),
		restock,
		needsFirstTest: items
			.filter((i) => i.needs_first_test)
			.map((i) => ({ id: i.id, name: i.name })),
		kits: (await allKitStatuses(svc, access))
			.filter((k) => k.status !== 'ok')
			.sort((a, b) => KIT_ORDER[a.status] - KIT_ORDER[b.status] || a.name.localeCompare(b.name)),
		groups: (await allGroupTotals(svc, access, { pinnedOnly: true })).map((t) => ({
			id: t.group.id,
			name: t.group.name,
			total: t.total,
			target: t.target,
			progress: t.progress,
			days_of_supply: t.days_of_supply
		}))
	};
}
