/** Shared label helpers for enum values (catalog messages only). */
import { m } from '#lib/paraglide/messages.js';

export function resultText(r: string): string {
	return r === 'ok' ? m.result_ok() : r === 'failed' ? m.result_failed() : m.result_attention();
}

export function intervalText(value: number | null, unit: string | null): string {
	if (!value || !unit) return m.interval_none();
	if (unit === 'days') return m.every_days({ count: value });
	if (unit === 'months') return m.every_months({ count: value });
	return m.every_years({ count: value });
}

export const USAGE_REASON_LIST = [
	'trip',
	'rotation',
	'expired_disposed',
	'damaged',
	'given_away',
	'other'
] as const;

export function reasonText(r: string): string {
	switch (r) {
		case 'trip':
			return m.reason_trip();
		case 'rotation':
			return m.reason_rotation();
		case 'expired_disposed':
			return m.reason_expired_disposed();
		case 'damaged':
			return m.reason_damaged();
		case 'given_away':
			return m.reason_given_away();
		case 'below_min':
			return m.reason_below_min();
		case 'restock_flag':
			return m.reason_restock_flag();
		case 'other':
			return m.reason_other();
		default:
			return r;
	}
}

export function kitStateText(s: string): string {
	return s === 'expired'
		? m.kit_expired()
		: s === 'incomplete'
			? m.kit_incomplete()
			: s === 'due'
				? m.kit_due()
				: m.kit_ok();
}

export function kitStateClass(s: string): string {
	return s === 'expired'
		? 'expired'
		: s === 'incomplete'
			? 'incomplete'
			: s === 'due'
				? 'due'
				: 'ok';
}
