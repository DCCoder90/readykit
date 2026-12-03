import { describe, expect, it } from 'vitest';
import { computeNextDue, dueState } from '#lib/server/services/due.ts';

const point = (p: Partial<Parameters<typeof computeNextDue>[0]> = {}) => ({
	interval_value: 6,
	interval_unit: 'months' as const,
	last_done_on: null,
	cap_at_expiry: 0,
	...p
});

describe('computeNextDue (PLAN › Rules › Next due)', () => {
	it('never inspected: due on the item created date (first-inspection catch-up)', () => {
		expect(computeNextDue(point(), { createdOn: '2026-03-02', earliestExpiry: null })).toBe(
			'2026-03-02'
		);
	});

	it('last_done_on + interval in days, months and years', () => {
		const ctx = { createdOn: '2026-01-01', earliestExpiry: null };
		expect(
			computeNextDue(
				point({ last_done_on: '2026-03-10', interval_value: 10, interval_unit: 'days' }),
				ctx
			)
		).toBe('2026-03-20');
		expect(computeNextDue(point({ last_done_on: '2026-03-10' }), ctx)).toBe('2026-09-10');
		expect(
			computeNextDue(
				point({ last_done_on: '2026-03-10', interval_value: 2, interval_unit: 'years' }),
				ctx
			)
		).toBe('2028-03-10');
	});

	it('month arithmetic clamps to the end of shorter months', () => {
		const ctx = { createdOn: '2026-01-01', earliestExpiry: null };
		expect(computeNextDue(point({ last_done_on: '2026-08-31', interval_value: 1 }), ctx)).toBe(
			'2026-09-30'
		);
		expect(
			computeNextDue(
				point({ last_done_on: '2028-02-29', interval_value: 1, interval_unit: 'years' }),
				ctx
			)
		).toBe('2029-02-28');
	});

	it('cap_at_expiry caps at the earliest effective expiry', () => {
		const p = point({ last_done_on: '2026-03-10', cap_at_expiry: 1 });
		expect(computeNextDue(p, { createdOn: '2026-01-01', earliestExpiry: '2026-05-01' })).toBe(
			'2026-05-01'
		);
		expect(computeNextDue(p, { createdOn: '2026-01-01', earliestExpiry: '2027-05-01' })).toBe(
			'2026-09-10'
		);
		expect(computeNextDue(p, { createdOn: '2026-01-01', earliestExpiry: null })).toBe('2026-09-10');
	});

	it('without cap_at_expiry, expiry is ignored', () => {
		expect(
			computeNextDue(point({ last_done_on: '2026-03-10' }), {
				createdOn: '2026-01-01',
				earliestExpiry: '2026-04-01'
			})
		).toBe('2026-09-10');
	});

	it('no interval: due once (catch-up), then nothing unless capped by expiry', () => {
		const none = point({ interval_value: null, interval_unit: null });
		expect(computeNextDue(none, { createdOn: '2026-01-05', earliestExpiry: null })).toBe(
			'2026-01-05'
		);
		expect(
			computeNextDue(
				{ ...none, last_done_on: '2026-02-01' },
				{ createdOn: '2026-01-05', earliestExpiry: null }
			)
		).toBeNull();
		expect(
			computeNextDue(
				{ ...none, last_done_on: '2026-02-01', cap_at_expiry: 1 },
				{ createdOn: '2026-01-05', earliestExpiry: '2026-08-01' }
			)
		).toBe('2026-08-01');
	});
});

describe('dueState — evaluated at read time, never stored', () => {
	it('overdue / due today / due soon / ok', () => {
		expect(dueState('2026-06-14', '2026-06-15', 14)).toBe('overdue');
		expect(dueState('2026-06-15', '2026-06-15', 14)).toBe('due');
		expect(dueState('2026-06-29', '2026-06-15', 14)).toBe('soon');
		expect(dueState('2026-06-30', '2026-06-15', 14)).toBe('ok');
		expect(dueState(null, '2026-06-15', 14)).toBe('none');
	});
});
