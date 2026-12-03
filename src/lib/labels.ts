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
