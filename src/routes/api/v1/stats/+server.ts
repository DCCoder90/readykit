import { api } from '#lib/server/api.ts';
import { AppError } from '#lib/server/errors.ts';
import {
	collectionStats,
	DEFAULT_HORIZON_DAYS,
	STATS_SECTIONS,
	type StatsSection
} from '#lib/server/services/metrics.ts';
import type { RequestHandler } from './$types';

const wholeNumber = (raw: string | null, fallback: number, name: string): number => {
	if (raw === null || raw === '') return fallback;
	if (!/^\d+$/.test(raw)) throw new AppError('validation', `${name} must be a whole number`);
	return Number(raw);
};

/** Collection metrics: counts, kits, readiness, expiries, usage, inspections, activity. */
export const GET: RequestHandler = api(async (event, access) => {
	const p = event.url.searchParams;
	const raw = p.get('include');
	let include: StatsSection[] | undefined;
	if (raw) {
		const keys = raw
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);
		const bad = keys.filter((k) => !(STATS_SECTIONS as readonly string[]).includes(k));
		if (bad.length) throw new AppError('validation', `unknown include: ${bad.join(', ')}`);
		include = keys as StatsSection[];
	}
	return collectionStats(event.locals.app.svc, access, {
		days: wholeNumber(p.get('days'), 30, 'days'),
		horizonDays: wholeNumber(p.get('horizon'), DEFAULT_HORIZON_DAYS, 'horizon'),
		include
	});
});
