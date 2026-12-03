import { describe, expect, it, vi } from 'vitest';
import { daily, exclusive, msUntilNext } from '#lib/server/scheduler.ts';

describe('scheduler timing', () => {
	it('waits until the next HH:MM in the given time zone', () => {
		// 2026-06-15 12:00Z = 07:00 in Chicago (CDT, UTC-5)
		const now = new Date('2026-06-15T12:00:00Z');
		expect(msUntilNext('08:30', 'America/Chicago', now)).toBe(90 * 60_000);
		// already past today -> tomorrow
		expect(msUntilNext('03:00', 'America/Chicago', now)).toBe(20 * 3600_000);
		expect(msUntilNext('12:00', 'UTC', now)).toBe(24 * 3600_000);
	});

	it('handles DST changes by re-evaluating local time', () => {
		// 2026-03-08 is the US spring-forward day; 03:00 local on 03-09 is 08:00Z (CDT)
		const now = new Date('2026-03-08T10:00:00Z'); // 05:00 CDT on 03-08 (after the switch)
		expect(msUntilNext('03:00', 'America/Chicago', now)).toBe(
			new Date('2026-03-09T08:00:00Z').getTime() - now.getTime()
		);
	});
});

describe('daily runner', () => {
	it('runs once per slot even if the timer fires early and the job is instant', async () => {
		vi.useFakeTimers();
		try {
			const start = new Date('2026-06-15T07:59:00Z');
			vi.setSystemTime(start);
			let runs = 0;
			const s = daily('08:00', 'UTC', () => {
				runs++;
				return Promise.resolve();
			});
			await vi.advanceTimersByTimeAsync(60_000); // reaches 08:00
			await vi.advanceTimersByTimeAsync(10 * 60_000);
			expect(runs).toBe(1);
			await vi.advanceTimersByTimeAsync(24 * 3600_000);
			expect(runs).toBe(2);
			s.stop();
			await vi.advanceTimersByTimeAsync(48 * 3600_000);
			expect(runs).toBe(2);
		} finally {
			vi.useRealTimers();
		}
	});

	it('exclusive() skips calls while a run is in flight', async () => {
		let release: () => void = () => undefined;
		let runs = 0;
		const job = exclusive(async () => {
			runs++;
			await new Promise<void>((r) => (release = r));
		});
		const first = job();
		await job(); // skipped
		release();
		await first;
		expect(runs).toBe(1);
		const again = job();
		release();
		await again;
		expect(runs).toBe(2);
	});
});
