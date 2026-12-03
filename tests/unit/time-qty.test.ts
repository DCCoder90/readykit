import { describe, expect, it } from 'vitest';
import {
	addDays,
	addInterval,
	addMonths,
	daysBetween,
	isIsoDate,
	minDate,
	todayIn,
	timeIn
} from '#lib/server/services/time.ts';
import { addQty, roundQty, subQty, mulQty } from '#lib/server/services/qty.ts';

describe('date math', () => {
	it('validates ISO dates', () => {
		expect(isIsoDate('2026-02-28')).toBe(true);
		expect(isIsoDate('2026-02-30')).toBe(false);
		expect(isIsoDate('2026-2-3')).toBe(false);
	});
	it('adds days, months and years with end-of-month clamping', () => {
		expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
		expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
		expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
		expect(addInterval('2024-02-29', 1, 'years')).toBe('2025-02-28');
		expect(addInterval('2026-03-01', 90, 'days')).toBe('2026-05-30');
		expect(addInterval('2026-03-31', 6, 'months')).toBe('2026-09-30');
	});
	it('computes day differences and minimums', () => {
		expect(daysBetween('2026-01-01', '2026-03-01')).toBe(59);
		expect(minDate(null, '2026-05-01', undefined, '2026-04-01')).toBe('2026-04-01');
		expect(minDate(null)).toBeNull();
	});
	it('evaluates "today" in the given time zone', () => {
		const instant = new Date('2026-06-16T03:30:00Z'); // still the 15th in Chicago
		expect(todayIn('America/Chicago', instant)).toBe('2026-06-15');
		expect(todayIn('Europe/Berlin', instant)).toBe('2026-06-16');
		expect(timeIn('America/Chicago', instant)).toBe('22:30');
	});
});

describe('decimal quantities', () => {
	it('never accumulates float noise', () => {
		expect(addQty(0.1, 0.2)).toBe(0.3);
		expect(subQty(1, 0.9)).toBe(0.1);
		expect(mulQty(3, 0.1)).toBe(0.3);
		expect(roundQty(-0)).toBe(0);
		let total = 0;
		for (let i = 0; i < 10; i++) total = addQty(total, 0.1);
		expect(total).toBe(1);
	});
});
