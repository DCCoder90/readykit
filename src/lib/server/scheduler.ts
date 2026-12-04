/**
 * In-process scheduler (PLAN › Architecture): nightly next_due sweep at SWEEP_TIME (server time
 * zone, `TZ`). Phase 8 adds the per-collection reminder digest.
 */
import type { Svc } from './services/context.ts';
import { sweepDue } from './services/inspections.ts';
import { runDueDigests } from './services/notifiers.ts';

/** Offset (ms) of a time zone from UTC at an instant. */
function tzOffset(timeZone: string, at: number): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit'
	}).formatToParts(new Date(at));
	const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
	const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
	return asUtc - Math.floor(at / 1000) * 1000;
}

/** UTC instant of a local wall-clock time in a time zone. */
function zonedInstant(
	y: number,
	m: number,
	d: number,
	hh: number,
	mm: number,
	timeZone: string
): number {
	const guess = Date.UTC(y, m - 1, d, hh, mm);
	let t = guess - tzOffset(timeZone, guess);
	t = guess - tzOffset(timeZone, t);
	return t;
}

/** Milliseconds until the next occurrence of HH:MM local time in `timeZone` (strictly after now). */
export function msUntilNext(hhmm: string, timeZone: string, now: Date = new Date()): number {
	const [hh, mm] = hhmm.split(':').map(Number);
	const local = new Date(now.getTime() + tzOffset(timeZone, now.getTime()));
	for (let add = 0; add < 3; add++) {
		const day = new Date(
			Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + add)
		);
		const t = zonedInstant(
			day.getUTCFullYear(),
			day.getUTCMonth() + 1,
			day.getUTCDate(),
			hh,
			mm,
			timeZone
		);
		if (t > now.getTime()) return t - now.getTime();
	}
	throw new Error('unreachable');
}

export interface Scheduler {
	stop(): void;
}

/** Wraps a job so that only one run is in flight at a time (extra calls while running are skipped). */
export function exclusive(fn: () => Promise<void>): () => Promise<void> {
	let running = false;
	return async () => {
		if (running) return;
		running = true;
		try {
			await fn();
		} finally {
			running = false;
		}
	};
}

/**
 * Runs `fn` every day at HH:MM in `timeZone`. The next run is computed from the slot that just fired
 * (plus a minute), not from "now", so an early timer or a fast job can never fire twice for one slot.
 */
export function daily(
	hhmm: string,
	timeZone: string,
	fn: () => Promise<void>,
	clock: () => Date = () => new Date()
): Scheduler {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let stopped = false;
	const arm = (from: Date) => {
		if (stopped) return;
		const now = clock();
		const target = from.getTime() + msUntilNext(hhmm, timeZone, from);
		timer = setTimeout(
			() => {
				void fn()
					.catch((e: unknown) => console.error('[readykit] scheduled job failed', e))
					.finally(() => arm(new Date(Math.max(target + 60_000, clock().getTime()))));
			},
			Math.max(0, target - now.getTime())
		);
		timer.unref?.();
	};
	arm(clock());
	return {
		stop() {
			stopped = true;
			if (timer) clearTimeout(timer);
		}
	};
}

/** Runs `fn` every `ms` (and never twice at once). */
export function every(ms: number, fn: () => Promise<void>): Scheduler {
	const job = exclusive(fn);
	const timer = setInterval(() => {
		void job().catch((e: unknown) => console.error('[readykit] scheduled job failed', e));
	}, ms);
	timer.unref?.();
	return { stop: () => clearInterval(timer) };
}

export function startScheduler(svc: Svc, opts: { sweepTime: string; appUrl: string }): Scheduler {
	const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
	const sweep = exclusive(async () => {
		const r = await sweepDue(svc);
		console.log(`[readykit] next_due sweep: ${r.checked} points checked, ${r.changed} corrected`);
	});
	// once at start-up (catches anything missed while stopped), then nightly; never two at once
	void sweep().catch((e: unknown) => console.error('[readykit] start-up sweep failed', e));
	const nightly = daily(opts.sweepTime, tz, sweep);
	// reminder digests: each collection at its own digest time, checked every minute
	const digests = every(60_000, async () => {
		const r = await runDueDigests(svc, opts.appUrl);
		if (r.collections)
			console.log(
				`[readykit] digests: ${r.collections} collections, ${r.sent} sent, ${r.failed} failed`
			);
	});
	return {
		stop() {
			nightly.stop();
			digests.stop();
		}
	};
}
