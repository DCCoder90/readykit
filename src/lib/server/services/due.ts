/**
 * Next-due rules (PLAN › Rules › Next due). Pure functions; the stored value is maintained by
 * `recomputeDue` in inspections.ts and checked against these by tests and the nightly sweep.
 */
import type { IntervalUnit } from '../db/schema.ts';
import { addDays, addInterval, minDate } from './time.ts';

export interface DuePoint {
	interval_value: number | null;
	interval_unit: IntervalUnit | null;
	last_done_on: string | null;
	cap_at_expiry: number;
}

export interface DueContext {
	/** the item's created date in the collection's time zone */
	createdOn: string;
	/** earliest effective expiry of the item's live batches with quantity > 0 */
	earliestExpiry: string | null;
}

/**
 * - never inspected → the item's created date (first-inspection catch-up)
 * - else last_done_on + interval (no interval → nothing further is due)
 * - cap_at_expiry → capped at the earliest effective expiry
 */
export function computeNextDue(p: DuePoint, ctx: DueContext): string | null {
	const hasInterval = p.interval_value !== null && p.interval_value > 0 && p.interval_unit !== null;
	let base: string | null;
	if (!p.last_done_on) base = ctx.createdOn;
	else if (hasInterval)
		base = addInterval(p.last_done_on, p.interval_value as number, p.interval_unit as IntervalUnit);
	else base = null;
	return p.cap_at_expiry ? minDate(base, ctx.earliestExpiry) : base;
}

export type DueState = 'overdue' | 'due' | 'soon' | 'ok' | 'none';

/** Read-time evaluation against the collection's today. "Overdue" is never stored. */
export function dueState(nextDue: string | null, today: string, soonDays: number): DueState {
	if (!nextDue) return 'none';
	if (nextDue < today) return 'overdue';
	if (nextDue === today) return 'due';
	if (nextDue <= addDays(today, soonDays)) return 'soon';
	return 'ok';
}
