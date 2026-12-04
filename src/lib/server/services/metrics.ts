/**
 * Collection metrics for the dashboard charts and GET /api/v1/stats. Queries are portable Kysely
 * (no dialect SQL); timestamps are turned into calendar dates and bucketed in JS, in the
 * collection's time zone. Attention counts come from dashboard() so they always match the lists.
 */
import type { InspectionResult, UsageReason } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { assertRead, type Access, type Svc } from './context.ts';
import { dashboard, datedBatches } from './dashboard.ts';
import { allGroupTotals } from './groups.ts';
import { allKitStatuses, type KitState } from './kits.ts';
import { addDays, dateOfTimestamp, isIsoDate, todayIn } from './time.ts';
import { USAGE_REASONS } from './usage.ts';

export const STATS_SECTIONS = [
	'counts',
	'kits',
	'readiness',
	'expiries',
	'usage',
	'inspections',
	'activity'
] as const;
export type StatsSection = (typeof STATS_SECTIONS)[number];
export const STATS_DAYS = [30, 90, 365] as const;
export type StatsDays = (typeof STATS_DAYS)[number];
export const DEFAULT_HORIZON_DAYS = 90;
export const MAX_HORIZON_DAYS = 365;

export type BucketUnit = 'day' | 'week';
/** `start` is the bucket's first day: the day itself, or the Monday of the week. */
export interface Bucket {
	start: string;
	count: number;
}

export interface CollectionStats {
	today: string;
	days: StatsDays;
	/** first day of the window (today - days + 1); the window ends today */
	from: string;
	horizon_days: number;
	counts?: {
		/** live, non-retired items that are not kits */
		items: number;
		kits: number;
		locations: number;
		/** live batches with quantity > 0 */
		batches: number;
		points: number;
		shopping_open: number;
		overdue: number;
		due_soon: number;
		expiring: number;
		rotate_soon: number;
		restock: number;
		needs_first_test: number;
		/** kits whose status is not ok */
		kits_attention: number;
	};
	kits?: Record<KitState, number> & { total: number };
	readiness?: {
		id: string;
		name: string;
		pinned: boolean;
		total: { amount: number; unit: string };
		target: { amount: number; unit: string } | null;
		progress: number | null;
		days_of_supply: number | null;
	}[];
	expiries?: {
		/** batches already past their effective expiry */
		expired: number;
		/** batches expiring from today to today + horizon_days, by week (Monday start) */
		weeks: Bucket[];
	};
	usage?: {
		/** 'day' for 30 days, otherwise 'week' */
		unit: BucketUnit;
		/** number of uses (one Use action, however many batches it drew from) */
		buckets: Bucket[];
		by_reason: Record<UsageReason, number>;
		total: number;
	};
	inspections?: Record<InspectionResult, number> & { total: number };
	activity?: {
		/** items and kits created, by week */
		items_added: Bucket[];
		/** batches by acquired_on (day precision), otherwise by when they were added; by week */
		batches_acquired: Bucket[];
	};
}

export interface StatsOptions {
	days?: number;
	horizonDays?: number;
	include?: readonly StatsSection[];
}

/** Monday of the week containing `date`. */
export function weekStart(date: string): string {
	const dow = new Date(date + 'T00:00:00Z').getUTCDay(); // 0 = Sunday
	return addDays(date, -((dow + 6) % 7));
}

/**
 * Counts `dates` into zero-filled buckets covering `from`..`to` (both inclusive). Week buckets
 * start on Monday, so the first one may start before `from`; dates outside the range are ignored.
 */
export function bucketDates(
	dates: readonly string[],
	from: string,
	to: string,
	unit: BucketUnit
): Bucket[] {
	const step = unit === 'day' ? 1 : 7;
	const out: Bucket[] = [];
	const index = new Map<string, Bucket>();
	for (let d = unit === 'day' ? from : weekStart(from); d <= to; d = addDays(d, step)) {
		const b = { start: d, count: 0 };
		out.push(b);
		index.set(d, b);
	}
	for (const d of dates) {
		if (d < from || d > to) continue;
		const b = index.get(unit === 'day' ? d : weekStart(d));
		if (b) b.count++;
	}
	return out;
}

const zeroes = <K extends string>(keys: readonly K[]): Record<K, number> =>
	Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

/** Lower UTC bound for timestamps that can fall on or after `from` in any time zone. */
const utcLowerBound = (from: string) => addDays(from, -1) + 'T00:00:00.000Z';

export async function collectionStats(
	svc: Svc,
	access: Access,
	opts: StatsOptions = {}
): Promise<CollectionStats> {
	assertRead(access);
	const days = opts.days ?? 30;
	if (!STATS_DAYS.includes(days as StatsDays))
		throw new AppError('validation', `days must be one of ${STATS_DAYS.join(', ')}`);
	const horizon = opts.horizonDays ?? DEFAULT_HORIZON_DAYS;
	if (!Number.isInteger(horizon) || horizon < 1 || horizon > MAX_HORIZON_DAYS)
		throw new AppError(
			'validation',
			`horizon must be a whole number from 1 to ${MAX_HORIZON_DAYS}`
		);
	const want = new Set<StatsSection>(opts.include ?? STATS_SECTIONS);
	const c = access.collectionId;
	const tz = access.timezone;
	const today = todayIn(tz, svc.now());
	const from = addDays(today, 1 - days);
	const out: CollectionStats = { today, days: days as StatsDays, from, horizon_days: horizon };

	if (want.has('counts')) {
		const count = async (q: {
			executeTakeFirst(): Promise<{ n: number | string | bigint } | undefined>;
		}) => Number((await q.executeTakeFirst())?.n ?? 0);
		const liveItems = (kit: 0 | 1) =>
			svc.db
				.selectFrom('items')
				.select((eb) => eb.fn.countAll().as('n'))
				.where('collection_id', '=', c)
				.where('deleted_at', 'is', null)
				.where('status', '!=', 'retired')
				.where('is_kit', '=', kit);
		const d = await dashboard(svc, access);
		out.counts = {
			items: await count(liveItems(0)),
			kits: await count(liveItems(1)),
			locations: await count(
				svc.db
					.selectFrom('locations')
					.select((eb) => eb.fn.countAll().as('n'))
					.where('collection_id', '=', c)
					.where('deleted_at', 'is', null)
			),
			batches: await count(
				svc.db
					.selectFrom('batches as b')
					.innerJoin('items as i', 'i.id', 'b.item_id')
					.select((eb) => eb.fn.countAll().as('n'))
					.where('b.collection_id', '=', c)
					.where('b.deleted_at', 'is', null)
					.where('b.quantity', '>', 0)
					.where('i.deleted_at', 'is', null)
					.where('i.status', '!=', 'retired')
			),
			points: await count(
				svc.db
					.selectFrom('inspection_points as p')
					.innerJoin('items as i', 'i.id', 'p.item_id')
					.select((eb) => eb.fn.countAll().as('n'))
					.where('p.collection_id', '=', c)
					.where('p.deleted_at', 'is', null)
					.where('i.deleted_at', 'is', null)
					.where('i.status', '!=', 'retired')
			),
			shopping_open: await count(
				svc.db
					.selectFrom('shopping_list')
					.select((eb) => eb.fn.countAll().as('n'))
					.where('collection_id', '=', c)
					.where('deleted_at', 'is', null)
					.where('status', '=', 'open')
			),
			overdue: d.overdue.length,
			due_soon: d.dueSoon.length,
			expiring: d.expiring.length,
			rotate_soon: d.rotateSoon.length,
			restock: d.restock.length,
			needs_first_test: d.needsFirstTest.length,
			kits_attention: d.kits.length
		};
	}

	if (want.has('kits')) {
		const kits = { ...zeroes<KitState>(['ok', 'due', 'incomplete', 'expired']), total: 0 };
		for (const k of await allKitStatuses(svc, access)) {
			kits[k.status]++;
			kits.total++;
		}
		out.kits = kits;
	}

	if (want.has('readiness'))
		out.readiness = (await allGroupTotals(svc, access)).map((t) => ({
			id: t.group.id,
			name: t.group.name,
			pinned: !!t.group.pinned,
			total: t.total,
			target: t.target,
			progress: t.progress,
			days_of_supply: t.days_of_supply
		}));

	if (want.has('expiries')) {
		const dated = await datedBatches(svc, c);
		const end = addDays(today, horizon);
		out.expiries = {
			expired: dated.filter((b) => b.effective_expiry < today).length,
			weeks: bucketDates(
				dated.map((b) => b.effective_expiry),
				today,
				end,
				'week'
			)
		};
	}

	if (want.has('usage')) {
		const rows = await svc.db
			.selectFrom('usage as u')
			.innerJoin('items as i', 'i.id', 'u.item_id')
			.select(['u.item_id', 'u.at', 'u.reason'])
			.where('u.collection_id', '=', c)
			.where('u.deleted_at', 'is', null)
			.where('i.deleted_at', 'is', null)
			.where('u.at', '>=', utcLowerBound(from))
			.execute();
		// one Use writes a row per batch, all with the same item and timestamp
		const uses = new Map<string, { date: string; reason: UsageReason }>();
		for (const r of rows) {
			const date = dateOfTimestamp(r.at, tz);
			if (date >= from && date <= today)
				uses.set(`${r.item_id}|${r.at}`, { date, reason: r.reason });
		}
		const byReason = zeroes<UsageReason>(USAGE_REASONS);
		for (const u of uses.values()) byReason[u.reason]++;
		const unit: BucketUnit = days === 30 ? 'day' : 'week';
		out.usage = {
			unit,
			buckets: bucketDates(
				[...uses.values()].map((u) => u.date),
				from,
				today,
				unit
			),
			by_reason: byReason,
			total: uses.size
		};
	}

	if (want.has('inspections')) {
		const rows = await svc.db
			.selectFrom('inspections as x')
			.innerJoin('items as i', 'i.id', 'x.item_id')
			.select(['x.result'])
			.where('x.collection_id', '=', c)
			.where('x.deleted_at', 'is', null)
			.where('i.deleted_at', 'is', null)
			.where('x.performed_on', '>=', from)
			.where('x.performed_on', '<=', today)
			.execute();
		const res = { ...zeroes<InspectionResult>(['ok', 'attention', 'failed']), total: rows.length };
		for (const r of rows) res[r.result]++;
		out.inspections = res;
	}

	if (want.has('activity')) {
		const items = await svc.db
			.selectFrom('items')
			.select(['created_at'])
			.where('collection_id', '=', c)
			.where('deleted_at', 'is', null)
			.where('created_at', '>=', utcLowerBound(from))
			.execute();
		const batches = await svc.db
			.selectFrom('batches as b')
			.innerJoin('items as i', 'i.id', 'b.item_id')
			.select(['b.created_at', 'b.acquired_on', 'b.acquired_precision'])
			.where('b.collection_id', '=', c)
			.where('b.deleted_at', 'is', null)
			.where('i.deleted_at', 'is', null)
			.where((eb) =>
				eb.or([eb('b.acquired_on', '>=', from), eb('b.created_at', '>=', utcLowerBound(from))])
			)
			.execute();
		out.activity = {
			items_added: bucketDates(
				items.map((i) => dateOfTimestamp(i.created_at, tz)),
				from,
				today,
				'week'
			),
			batches_acquired: bucketDates(
				batches.map((b) =>
					b.acquired_on && b.acquired_precision === 'day' && isIsoDate(b.acquired_on)
						? b.acquired_on
						: dateOfTimestamp(b.created_at, tz)
				),
				from,
				today,
				'week'
			)
		};
	}

	return out;
}
