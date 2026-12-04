/**
 * Per-user UI preferences (users.prefs, JSON text). Shared by the server (SSR attributes on <html>)
 * and the client (live updates, the offline page's localStorage mirror).
 *
 * Reading is tolerant: an unknown or broken field falls back to its default instead of failing,
 * so a stale or hand-edited value never breaks a page. Writing is strict (see services/prefs.ts).
 */
import { z } from 'zod';

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export const DENSITIES = ['comfortable', 'compact'] as const;
export type Density = (typeof DENSITIES)[number];

/** A custom accent colour. Strict, lower-case: it ends up in a `style` attribute. */
export const HEX_RE = /^#[0-9a-f]{6}$/;

/** Accent presets: a light-theme and a dark-theme value each. The first is the default. */
export const ACCENT_PRESETS = [
	{ id: 'forest', light: '#1f5f4a', dark: '#5fbf98' },
	{ id: 'ocean', light: '#1d4f91', dark: '#7fb2f0' },
	{ id: 'teal', light: '#0f6470', dark: '#5cc8d6' },
	{ id: 'plum', light: '#6b2d6b', dark: '#d59ad5' },
	{ id: 'ember', light: '#a2400e', dark: '#f29a6b' },
	{ id: 'slate', light: '#3f4a5a', dark: '#a9b6c8' }
] as const;
export type AccentPreset = (typeof ACCENT_PRESETS)[number];
export type AccentId = AccentPreset['id'];
const ACCENT_IDS = ACCENT_PRESETS.map((a) => a.id) as [AccentId, ...AccentId[]];

const id = z.string().min(1).max(64);
const ids = z.array(id).max(100);

export const themeSchema = z.enum(THEMES);
export const densitySchema = z.enum(DENSITIES);
export const hexSchema = z.string().trim().toLowerCase().regex(HEX_RE);
export const accentSchema = z.union([z.enum(ACCENT_IDS), hexSchema]);
export const navSchema = z.object({ order: ids, hidden: ids, pinned: ids });
export const landingSchema = z.string().min(1).max(100);
export const dashboardSchema = z.object({
	widgets: z.array(z.object({ id, hidden: z.boolean() })).max(100)
});

export const prefsSchema = z.object({
	theme: themeSchema,
	accent: accentSchema,
	density: densitySchema,
	nav: navSchema,
	landing: landingSchema,
	dashboard: dashboardSchema
});
export type Prefs = z.infer<typeof prefsSchema>;

/** A change to the prefs: any top-level field; `nav` and `dashboard` may be partial. */
export const prefsPatchSchema = z
	.object({
		theme: themeSchema,
		accent: accentSchema,
		density: densitySchema,
		nav: navSchema.partial(),
		landing: landingSchema,
		dashboard: dashboardSchema.partial()
	})
	.partial()
	.strict();
export type PrefsPatch = z.input<typeof prefsPatchSchema>;

export const DEFAULT_PREFS: Prefs = Object.freeze({
	theme: 'system',
	accent: 'forest',
	density: 'comfortable',
	nav: { order: [], hidden: [], pinned: [] },
	landing: 'dashboard',
	dashboard: { widgets: [] }
});

function defaults(): Prefs {
	return structuredClone(DEFAULT_PREFS);
}

/** Field by field: whatever does not validate keeps its default. Never throws. */
export function parsePrefs(input: unknown): Prefs {
	let raw: unknown = input;
	if (typeof raw === 'string') {
		try {
			raw = JSON.parse(raw);
		} catch {
			raw = null;
		}
	}
	const out = defaults();
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
	const r = raw as Record<string, unknown>;
	const pick = <K extends keyof Prefs>(key: K, schema: z.ZodType<Prefs[K]>) => {
		const p = schema.safeParse(r[key]);
		if (p.success) out[key] = p.data;
	};
	pick('theme', themeSchema);
	pick('accent', accentSchema);
	pick('density', densitySchema);
	pick('landing', landingSchema);
	if (r.nav && typeof r.nav === 'object') {
		const nav = r.nav as Record<string, unknown>;
		for (const k of ['order', 'hidden', 'pinned'] as const) {
			const p = ids.safeParse(nav[k]);
			if (p.success) out.nav[k] = p.data;
		}
	}
	pick('dashboard', dashboardSchema);
	return out;
}

/** Applies a validated patch: top-level fields replace, `nav`/`dashboard` merge one level. */
export function mergePrefs(base: Prefs, patch: z.output<typeof prefsPatchSchema>): Prefs {
	return {
		...base,
		...patch,
		nav: { ...base.nav, ...patch.nav },
		dashboard: { ...base.dashboard, ...patch.dashboard }
	};
}

// ---------------------------------------------------------------- colour

function rgb(hex: string): [number, number, number] {
	const n = parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toHex([r, g, b]: [number, number, number]): string {
	return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

/** WCAG relative luminance of a `#rrggbb` colour. */
export function luminance(hex: string): number {
	const [r, g, b] = rgb(hex).map((v) => {
		const c = v / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two `#rrggbb` colours (1–21). */
export function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

export const LIGHT_TEXT = '#ffffff';
export const DARK_TEXT = '#0d1a14';

/** The text colour (white or near-black) with the better contrast on `hex`. */
export function accentText(hex: string): string {
	return contrast(hex, LIGHT_TEXT) >= contrast(hex, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;
}

/** Page backgrounds the accent is used on (links, focus) in each theme; mirrors app.css. */
export const LIGHT_BG = '#f6f5f1';
export const DARK_BG = '#141513';

/** Mixes `hex` toward `to` until it reaches 4.5:1 on `bg` (or gets there fully). */
function readableOn(hex: string, bg: string, to: string): string {
	const [a, b] = [rgb(hex), rgb(to)];
	for (let t = 0; t <= 1.0001; t += 0.05) {
		const c = toHex([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as [number, number, number]);
		if (contrast(c, bg) >= 4.5) return c;
	}
	return to;
}

/** Light- and dark-theme values for an accent pref (preset id or custom hex). */
export function accentPair(accent: string): { light: string; dark: string } {
	const preset = ACCENT_PRESETS.find((a) => a.id === accent);
	if (preset) return { light: preset.light, dark: preset.dark };
	if (!HEX_RE.test(accent)) return { light: ACCENT_PRESETS[0].light, dark: ACCENT_PRESETS[0].dark };
	return {
		light: readableOn(accent, LIGHT_BG, '#000000'),
		dark: readableOn(accent, DARK_BG, '#ffffff')
	};
}

export interface HtmlAttrs {
	theme: Theme;
	density: Density;
	/** CSS custom properties for the `style` attribute on <html>. Only validated hex values. */
	style: string;
	vars: Record<string, string>;
}

/** The attributes the server writes on <html> (and the client re-applies). */
export function htmlAttrs(prefs: Prefs): HtmlAttrs {
	const theme = (THEMES as readonly string[]).includes(prefs.theme) ? prefs.theme : 'system';
	const density = (DENSITIES as readonly string[]).includes(prefs.density)
		? prefs.density
		: 'comfortable';
	let { light, dark } = accentPair(prefs.accent);
	// defence in depth: nothing but a strict hex ever reaches the attribute
	if (!HEX_RE.test(light) || !HEX_RE.test(dark))
		({ light, dark } = accentPair(DEFAULT_PREFS.accent));
	const vars: Record<string, string> = {
		'--accent-l': light,
		'--accent-d': dark,
		'--accent-text-l': accentText(light),
		'--accent-text-d': accentText(dark)
	};
	const style = Object.entries(vars)
		.map(([k, v]) => `${k}:${v}`)
		.join(';');
	return { theme, density, style, vars };
}

/** Client: puts the attributes on an element (normally document.documentElement). */
export function applyHtmlAttrs(el: HTMLElement, attrs: HtmlAttrs): void {
	el.dataset.theme = attrs.theme;
	el.dataset.density = attrs.density;
	for (const [k, v] of Object.entries(attrs.vars)) el.style.setProperty(k, v);
}

/** localStorage key of the prefs mirror the offline page reads. */
export const PREFS_STORAGE_KEY = 'readykit.prefs';

/** Client: keeps the localStorage mirror in step with the signed-in user (null clears it). */
export function mirrorPrefs(prefs: Prefs | null): void {
	try {
		if (prefs) localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
		else localStorage.removeItem(PREFS_STORAGE_KEY);
	} catch {
		// storage blocked (private mode): the offline page just uses the defaults
	}
}

/** Client: the mirrored prefs (defaults when there are none). */
export function mirroredPrefs(): Prefs {
	try {
		return parsePrefs(localStorage.getItem(PREFS_STORAGE_KEY));
	} catch {
		return defaults();
	}
}
