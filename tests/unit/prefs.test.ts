import { describe, expect, it } from 'vitest';
import {
	ACCENT_PRESETS,
	accentPair,
	accentText,
	contrast,
	DARK_BG,
	DEFAULT_PREFS,
	htmlAttrs,
	LIGHT_BG,
	mergePrefs,
	parsePrefs,
	prefsPatchSchema
} from '#lib/prefs.ts';

describe('parsePrefs', () => {
	it('returns the defaults for missing, empty or broken input', () => {
		for (const input of [undefined, null, '', '{}', 'not json', '[1,2]', 42, { theme: 'neon' }])
			expect(parsePrefs(input)).toEqual(DEFAULT_PREFS);
	});

	it('keeps valid fields and replaces only the broken ones', () => {
		const p = parsePrefs(
			JSON.stringify({
				theme: 'dark',
				accent: '#ABCDEF',
				density: 'tiny',
				nav: { order: ['items', 'home'], hidden: 'scan', pinned: [1] },
				landing: '',
				dashboard: { widgets: [{ id: 'kpis', hidden: true }] },
				extra: 'ignored'
			})
		);
		expect(p).toEqual({
			...DEFAULT_PREFS,
			theme: 'dark',
			accent: '#abcdef',
			nav: { order: ['items', 'home'], hidden: [], pinned: [] },
			dashboard: { widgets: [{ id: 'kpis', hidden: true }] }
		});
	});

	it('never shares the default objects', () => {
		const p = parsePrefs('{}');
		p.nav.order.push('x');
		expect(DEFAULT_PREFS.nav.order).toEqual([]);
	});
});

describe('patches', () => {
	it('accepts presets and lower-cases custom hex colours', () => {
		expect(prefsPatchSchema.parse({ accent: 'ocean' })).toEqual({ accent: 'ocean' });
		expect(prefsPatchSchema.parse({ accent: ' #A1B2C3 ' })).toEqual({ accent: '#a1b2c3' });
	});

	it('rejects anything that is not a strict hex or preset (style injection)', () => {
		for (const accent of ['red', '#abc', '#abcdeg', '#123456;color:red', 'url(x)', '#1234567'])
			expect(prefsPatchSchema.safeParse({ accent }).success).toBe(false);
		expect(prefsPatchSchema.safeParse({ theme: 'neon' }).success).toBe(false);
		expect(prefsPatchSchema.safeParse({ unknown: 1 }).success).toBe(false);
	});

	it('merges nav and dashboard one level deep', () => {
		const base = { ...DEFAULT_PREFS, nav: { order: ['a'], hidden: ['b'], pinned: [] } };
		const out = mergePrefs(
			base,
			prefsPatchSchema.parse({ nav: { pinned: ['c'] }, theme: 'light' })
		);
		expect(out.nav).toEqual({ order: ['a'], hidden: ['b'], pinned: ['c'] });
		expect(out.theme).toBe('light');
		expect(out.dashboard).toEqual(DEFAULT_PREFS.dashboard);
	});
});

describe('colours', () => {
	it('the default accent is the original pair', () => {
		expect(ACCENT_PRESETS[0]).toMatchObject({ light: '#1f5f4a', dark: '#5fbf98' });
		expect(accentPair(DEFAULT_PREFS.accent)).toEqual({ light: '#1f5f4a', dark: '#5fbf98' });
	});

	it('computes WCAG contrast', () => {
		expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
		expect(contrast('#777777', '#777777')).toBe(1);
	});

	it('picks the more readable text colour', () => {
		expect(accentText('#1f5f4a')).toBe('#ffffff');
		expect(accentText('#5fbf98')).not.toBe('#ffffff');
		expect(accentText('#ffff00')).not.toBe('#ffffff');
	});

	it('every preset is readable on its page background', () => {
		for (const a of ACCENT_PRESETS) {
			expect(contrast(a.light, LIGHT_BG)).toBeGreaterThanOrEqual(4.5);
			expect(contrast(a.dark, DARK_BG)).toBeGreaterThanOrEqual(4.5);
		}
	});

	it('derives readable light and dark values from a custom colour', () => {
		const pale = accentPair('#ffe680');
		expect(contrast(pale.light, LIGHT_BG)).toBeGreaterThanOrEqual(4.5);
		expect(pale.dark).toBe('#ffe680');
		const deep = accentPair('#101060');
		expect(deep.light).toBe('#101060');
		expect(contrast(deep.dark, DARK_BG)).toBeGreaterThanOrEqual(4.5);
		expect(accentPair('nonsense')).toEqual(accentPair('forest'));
	});
});

describe('htmlAttrs', () => {
	it('renders the defaults', () => {
		expect(htmlAttrs(DEFAULT_PREFS)).toMatchObject({
			theme: 'system',
			density: 'comfortable',
			style: '--accent-l:#1f5f4a;--accent-d:#5fbf98;--accent-text-l:#ffffff;--accent-text-d:#0d1a14'
		});
	});

	it('only ever writes strict hex values into the style attribute', () => {
		const attrs = htmlAttrs({
			...DEFAULT_PREFS,
			theme: 'dark',
			density: 'compact',
			accent: '#123456"><script>'
		});
		expect(attrs.theme).toBe('dark');
		expect(attrs.density).toBe('compact');
		expect(attrs.style).toBe(htmlAttrs(DEFAULT_PREFS).style);
		const bad = htmlAttrs({ ...DEFAULT_PREFS, theme: 'x' as 'dark', density: 'y' as 'compact' });
		expect(bad).toMatchObject({ theme: 'system', density: 'comfortable' });
		for (const v of Object.values(htmlAttrs({ ...DEFAULT_PREFS, accent: '#ffe680' }).vars))
			expect(v).toMatch(/^#[0-9a-f]{6}$/);
	});
});
