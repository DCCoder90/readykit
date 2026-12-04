/** Locale-aware formatting. All dates and numbers shown in the UI go through Intl. */
import { getLocale } from '#lib/paraglide/runtime.js';

const loc = () => getLocale();

/** Calendar date (YYYY-MM-DD) -> localized medium date. */
export function fmtDate(date: string | null | undefined): string {
	if (!date) return '';
	return new Intl.DateTimeFormat(loc(), { dateStyle: 'medium', timeZone: 'UTC' }).format(
		new Date(date + 'T00:00:00Z')
	);
}

/** Month precision ("Mar 2026") or year precision ("2026") for acquired dates. */
export function fmtDatePrecision(
	date: string | null | undefined,
	precision: 'day' | 'month' | 'year'
): string {
	if (!date) return '';
	const d = new Date(date + 'T00:00:00Z');
	if (precision === 'year')
		return new Intl.DateTimeFormat(loc(), { year: 'numeric', timeZone: 'UTC' }).format(d);
	if (precision === 'month')
		return new Intl.DateTimeFormat(loc(), {
			year: 'numeric',
			month: 'short',
			timeZone: 'UTC'
		}).format(d);
	return fmtDate(date);
}

/** UTC timestamp -> localized date + time in a time zone. */
export function fmtDateTime(iso: string | null | undefined, timeZone?: string): string {
	if (!iso) return '';
	return new Intl.DateTimeFormat(loc(), {
		dateStyle: 'medium',
		timeStyle: 'short',
		timeZone
	}).format(new Date(iso));
}

export function fmtNumber(n: number | null | undefined, maxFractionDigits = 2): string {
	if (n === null || n === undefined || Number.isNaN(n)) return '';
	return new Intl.NumberFormat(loc(), { maximumFractionDigits: maxFractionDigits }).format(n);
}

export function fmtMoney(
	n: number | null | undefined,
	currency: string | null | undefined
): string {
	if (n === null || n === undefined) return '';
	if (!currency) return fmtNumber(n, 2);
	try {
		return new Intl.NumberFormat(loc(), { style: 'currency', currency }).format(n);
	} catch {
		return `${fmtNumber(n, 2)} ${currency}`;
	}
}

export function fmtPercent(fraction: number): string {
	return new Intl.NumberFormat(loc(), { style: 'percent', maximumFractionDigits: 0 }).format(
		fraction
	);
}

export function fmtBytes(n: number): string {
	const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const;
	let i = 0;
	let v = n;
	while (v >= 1024 && i < units.length - 1) {
		v /= 1024;
		i++;
	}
	return new Intl.NumberFormat(loc(), {
		style: 'unit',
		unit: units[i],
		unitDisplay: 'short',
		maximumFractionDigits: 1
	}).format(v);
}

/** Relative day count ("in 3 days", "2 days ago", "today"). */
export function fmtRelativeDays(days: number): string {
	return new Intl.RelativeTimeFormat(loc(), { numeric: 'auto' }).format(days, 'day');
}

/** Calendar date (YYYY-MM-DD) -> short day and month ("Dec 4"), for chart axes. */
export function fmtDayMonth(date: string): string {
	return new Intl.DateTimeFormat(loc(), { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
		new Date(date + 'T00:00:00Z')
	);
}

/** Compact count for axes and tiles (1,284 / 12.9K). */
export function fmtCompact(n: number): string {
	return new Intl.NumberFormat(loc(), {
		notation: n >= 10_000 ? 'compact' : 'standard',
		maximumFractionDigits: 1
	}).format(n);
}
