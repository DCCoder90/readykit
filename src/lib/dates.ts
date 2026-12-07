/**
 * Shared by the server and the offline client (pure; only a type import from the schema).
 * Date helpers. Dates are ISO `YYYY-MM-DD` strings (calendar dates, no time zone);
 * timestamps are ISO-8601 UTC strings. "Today" always depends on a collection's time zone.
 */
import type { IntervalUnit } from './server/db/schema.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(s: string): boolean {
	if (!DATE_RE.test(s)) return false;
	const d = new Date(s + 'T00:00:00Z');
	return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Today's calendar date in the given IANA time zone. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
	// en-CA formats as YYYY-MM-DD
	return new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(now);
}

/** Wall-clock "HH:MM" in the given time zone. */
export function timeIn(timeZone: string, now: Date = new Date()): string {
	return new Intl.DateTimeFormat('en-GB', {
		timeZone,
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).format(now);
}

export function isValidTimeZone(tz: string): boolean {
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: tz });
		return true;
	} catch {
		return false;
	}
}

/**
 * Time zones offered in forms: the IANA zones the runtime knows, with `UTC` first. Node's
 * `Intl.supportedValuesOf('timeZone')` leaves `UTC` out, so a browser set to UTC (servers, CI,
 * some Linux desktops) had nothing selected and could not create a collection.
 */
export function timeZoneOptions(): string[] {
	return ['UTC', ...Intl.supportedValuesOf('timeZone').filter((z) => z !== 'UTC')];
}

function parts(date: string): [number, number, number] {
	const [y, m, d] = date.split('-').map(Number);
	return [y, m, d];
}
function fmt(y: number, m: number, d: number): string {
	return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function daysInMonth(y: number, m: number): number {
	return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addDays(date: string, days: number): string {
	const t = Date.parse(date + 'T00:00:00Z') + days * 86_400_000;
	return new Date(t).toISOString().slice(0, 10);
}

/**
 * Calendar month arithmetic, clamped to the end of the month:
 * 2026-01-31 + 1 month = 2026-02-28; 2024-02-29 + 1 year = 2025-02-28.
 */
export function addMonths(date: string, months: number): string {
	const [y, m, d] = parts(date);
	const total = y * 12 + (m - 1) + months;
	const ny = Math.floor(total / 12);
	const nm = (total % 12) + 1;
	return fmt(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export function addInterval(date: string, value: number, unit: IntervalUnit): string {
	switch (unit) {
		case 'days':
			return addDays(date, value);
		case 'months':
			return addMonths(date, value);
		case 'years':
			return addMonths(date, value * 12);
	}
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
	return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000);
}

export const minDate = (...ds: (string | null | undefined)[]): string | null =>
	ds
		.filter((d): d is string => !!d)
		.reduce<string | null>((a, b) => (a === null || b < a ? b : a), null);

/** UTC timestamp -> calendar date in a time zone. */
export const dateOfTimestamp = (iso: string, timeZone: string): string =>
	todayIn(timeZone, new Date(iso));

/** Due state of a stored next_due against the collection's today. */
export type DueState = 'overdue' | 'due' | 'soon' | 'ok' | 'none';

/** Read-time evaluation against the collection's today. "Overdue" is never stored. */
export function dueState(nextDue: string | null, today: string, soonDays: number): DueState {
	if (!nextDue) return 'none';
	if (nextDue < today) return 'overdue';
	if (nextDue === today) return 'due';
	if (nextDue <= addDays(today, soonDays)) return 'soon';
	return 'ok';
}
