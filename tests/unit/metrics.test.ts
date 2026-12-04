import { describe, expect, it } from 'vitest';
import { bucketDates, weekStart } from '#lib/server/services/metrics.ts';

describe('bucketDates', () => {
	it('weeks start on Monday', () => {
		expect(weekStart('2026-06-15')).toBe('2026-06-15'); // Monday
		expect(weekStart('2026-06-21')).toBe('2026-06-15'); // Sunday
		expect(weekStart('2026-06-16')).toBe('2026-06-15');
		expect(weekStart('2026-01-01')).toBe('2025-12-29'); // across a year
	});

	it('daily buckets are zero-filled and inclusive at both ends', () => {
		expect(
			bucketDates(
				['2026-03-01', '2026-03-03', '2026-03-03', '2026-02-28', '2026-03-04'],
				'2026-03-01',
				'2026-03-03',
				'day'
			)
		).toEqual([
			{ start: '2026-03-01', count: 1 },
			{ start: '2026-03-02', count: 0 },
			{ start: '2026-03-03', count: 2 }
		]);
		expect(bucketDates([], '2026-03-01', '2026-03-01', 'day')).toEqual([
			{ start: '2026-03-01', count: 0 }
		]);
		expect(bucketDates([], '2026-03-02', '2026-03-01', 'day')).toEqual([]);
	});

	it('weekly buckets start on the Monday on or before `from`, but ignore dates before it', () => {
		// 2026-06-17 is a Wednesday; 2026-06-28 a Sunday
		expect(
			bucketDates(
				['2026-06-15', '2026-06-17', '2026-06-21', '2026-06-22', '2026-06-28', '2026-06-29'],
				'2026-06-17',
				'2026-06-28',
				'week'
			)
		).toEqual([
			{ start: '2026-06-15', count: 2 },
			{ start: '2026-06-22', count: 2 }
		]);
		expect(bucketDates([], '2026-06-15', '2026-07-13', 'week').map((b) => b.start)).toEqual([
			'2026-06-15',
			'2026-06-22',
			'2026-06-29',
			'2026-07-06',
			'2026-07-13'
		]);
	});
});
