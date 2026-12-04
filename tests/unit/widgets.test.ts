import { describe, expect, it } from 'vitest';
import {
	isWidgetId,
	moveWidget,
	resolveWidgets,
	statsFor,
	toPrefs,
	WIDGETS
} from '../../src/lib/dashboard/widgets.ts';
import {
	arcPath,
	columnPath,
	edgeTicks,
	niceScale
} from '../../src/lib/components/charts/scale.ts';

const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
const DEFAULT = WIDGETS.map((w) => w.id);

describe('resolveWidgets', () => {
	it('defaults to the registry order, all shown', () => {
		expect(ids(resolveWidgets([]))).toEqual(DEFAULT);
		expect(ids(resolveWidgets(undefined))).toEqual(DEFAULT);
		expect(resolveWidgets([]).every((w) => !w.hidden)).toBe(true);
		expect(new Set(DEFAULT).size).toBe(DEFAULT.length);
	});

	it('keeps the stored order and flags, drops unknown ids and duplicates', () => {
		const r = resolveWidgets([
			{ id: 'usage_chart', hidden: false },
			{ id: 'gone', hidden: true },
			{ id: 'kpis', hidden: true },
			{ id: 'usage_chart', hidden: true }
		]);
		expect(ids(r).slice(0, 2)).toEqual(['usage_chart', 'kpis']);
		expect(r[0].hidden).toBe(false);
		expect(r[1].hidden).toBe(true);
		expect(ids(r)).not.toContain('gone');
		expect(r).toHaveLength(WIDGETS.length);
	});

	it('appends widgets the stored list does not mention, shown, in registry order', () => {
		const r = resolveWidgets([{ id: 'restock', hidden: true }]);
		expect(ids(r)).toEqual(['restock', ...DEFAULT.filter((id) => id !== 'restock')]);
		expect(r.slice(1).every((w) => !w.hidden)).toBe(true);
	});

	it('carries the registry size and stats', () => {
		const kpis = resolveWidgets([]).find((w) => w.id === 'kpis');
		expect(kpis?.size).toBe('full');
		expect(kpis?.stats).toContain('counts');
	});
});

describe('moveWidget / toPrefs / statsFor', () => {
	it('swaps with the neighbour and stops at the ends', () => {
		const base = resolveWidgets([]);
		expect(ids(moveWidget(base, 'attention', 'up')).slice(0, 2)).toEqual(['attention', 'kpis']);
		expect(ids(moveWidget(base, 'kpis', 'down')).slice(0, 2)).toEqual(['attention', 'kpis']);
		expect(ids(moveWidget(base, 'kpis', 'up'))).toEqual(DEFAULT);
		expect(ids(moveWidget(base, 'first_test', 'down'))).toEqual(DEFAULT);
		expect(ids(moveWidget(base, 'nope', 'up'))).toEqual(DEFAULT);
	});

	it('stores every widget with its flag; round-trips', () => {
		const r = resolveWidgets([{ id: 'groups', hidden: true }]);
		const stored = toPrefs(r);
		expect(stored).toHaveLength(WIDGETS.length);
		expect(stored[0]).toEqual({ id: 'groups', hidden: true });
		expect(resolveWidgets(stored)).toEqual(r);
	});

	it('asks only for the sections visible widgets need', () => {
		const all = resolveWidgets([]);
		expect(statsFor(all).sort()).toEqual(['counts', 'expiries', 'kits', 'readiness', 'usage']);
		const hide = (keep: string[]) => all.map((w) => ({ ...w, hidden: !keep.includes(w.id) }));
		expect(statsFor(hide(['kit_donut', 'groups']))).toEqual(['kits']);
		expect(statsFor(hide(['attention', 'expiring']))).toEqual([]);
	});

	it('recognises ids', () => {
		expect(isWidgetId('kpis')).toBe(true);
		expect(isWidgetId('nope')).toBe(false);
	});
});

describe('chart scales', () => {
	it('picks a clean 1/2/5 axis that covers the data', () => {
		expect(niceScale(0)).toEqual({ max: 1, step: 1, ticks: [0, 1] });
		expect(niceScale(3).ticks).toEqual([0, 1, 2, 3]);
		expect(niceScale(7)).toMatchObject({ max: 8, step: 2 });
		expect(niceScale(41)).toMatchObject({ max: 60, step: 20 });
		expect(niceScale(1234).max).toBeGreaterThanOrEqual(1234);
	});

	it('draws nothing for a zero column and rounds only the data end', () => {
		expect(columnPath(0, 0, 10, 0)).toBe('');
		const d = columnPath(0, 10, 10, 20);
		expect(d.startsWith('M0,30V14')).toBe(true);
		expect(d.endsWith('V30Z')).toBe(true);
	});

	it('labels the first, middle and last positions', () => {
		expect(edgeTicks(0)).toEqual([]);
		expect(edgeTicks(1)).toEqual([0]);
		expect(edgeTicks(30)).toEqual([0, 14, 29]);
	});

	it('draws arcs with the large-arc flag past half a turn', () => {
		expect(arcPath(50, 50, 40, 20, 0, Math.PI / 2)).toContain(' 0 0 1 ');
		expect(arcPath(50, 50, 40, 20, 0, Math.PI * 1.5)).toContain(' 0 1 1 ');
	});
});
