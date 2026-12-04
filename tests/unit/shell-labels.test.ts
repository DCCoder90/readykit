/**
 * Guard for the e2e locators (plan › cross-cutting constraints): Playwright matches labels and
 * accessible names by case-insensitive substring, and hidden elements count for `getByLabel`. The
 * shell (sidebar, top bar, bottom nav) and the command palette are on almost every page, so a
 * shell string containing e.g. "Name" or "Save" would silently make `getByLabel('Name')` or
 * `getByRole('button', { name: 'Save' })` ambiguous in tests that have nothing to do with the shell.
 *
 * The message keys are read from the components' source, so new strings are checked automatically.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import en from '../../messages/en.json' with { type: 'json' };

const SOURCES = [
	'src/lib/components/AppShell.svelte',
	'src/lib/components/Sidebar.svelte',
	'src/lib/components/TopBar.svelte',
	'src/lib/components/BottomNav.svelte',
	'src/lib/components/CommandPalette.svelte',
	// labels rendered through m[item.label]() by the sidebar and the palette
	'src/lib/nav.ts',
	'src/lib/palette.ts'
];

const BANNED = [
	'Name',
	'Quantity',
	'Email',
	'Password',
	'Reason',
	'Notes',
	'Line',
	'Units',
	'OK',
	'Kit',
	'Type',
	'What',
	'Date',
	'Inside',
	'Every',
	'Role',
	'Access',
	'Collection',
	'Search',
	'Required',
	'Save',
	'Dark',
	'Compact',
	'Ocean',
	'Apply'
];

/**
 * Pre-existing strings kept on purpose. The tests that use these words already scope or
 * `exact`-match their locators, so these are known not to collide. Do not add to this list
 * without checking every e2e locator that uses the banned word.
 */
const EXCLUDED: Record<string, string> = {
	app_name: 'brand text "readykit" (plain text, never a label or a control name)',
	collection_switch: 'the collection switcher label (pre-dates the shell; tests use it exactly)',
	collection_settings: 'nav link to an existing page, owner only; tests match it exactly',
	nav_kits: 'nav link text "Kits" (tests use { exact: true } for the "Kit" select)',
	templates_title: 'nav link to the existing "Kit templates" page',
	nav_search: 'phone header search icon "Search" (pre-dates the palette)',
	// palette content is rendered only while the palette dialog is open (D-99)
	palette_kit: 'palette option marker, rendered only while the palette is open',
	palette_looking: '"Looking…" (contains "ok"), rendered only while the palette is open',
	palette_offline: '"offline" (contains "line"), rendered only while the palette is open',
	palette_offline_link: '"offline" (contains "line"), rendered only while the palette is open'
};

const catalog = en as Record<string, unknown>;

function shellKeys(): string[] {
	const keys = new Set<string>();
	for (const file of SOURCES) {
		const src = fs.readFileSync(file, 'utf8');
		for (const [, key] of src.matchAll(/(?<![\w.$])m\.([a-z][a-z0-9_]*)\b/g)) keys.add(key);
		for (const [, key] of src.matchAll(/\blabel: '([a-z][a-z0-9_]*)'/g)) keys.add(key);
	}
	// `m.` also matches unrelated locals (a RegExp match named `m`); svelte-check catches typos
	return [...keys].filter((k) => k in catalog).sort();
}

/** Every user-visible text of a message (plain, or the match variants of a plural message). */
function texts(value: unknown): string[] {
	if (typeof value === 'string') return [value];
	if (Array.isArray(value)) return value.flatMap(texts);
	if (value && typeof value === 'object') {
		const v = value as Record<string, unknown>;
		if ('match' in v) return texts(Object.values(v.match as Record<string, unknown>));
		return [];
	}
	return [];
}

describe('shell and palette strings', () => {
	const keys = shellKeys();

	it('finds the shell message keys', () => {
		expect(keys.length).toBeGreaterThan(40);
		for (const k of ['nav_main', 'nav_items', 'nav_section_plan', 'palette_title', 'theme_toggle'])
			expect(keys).toContain(k);
	});

	it('every exclusion is still used (remove stale ones)', () => {
		expect(Object.keys(EXCLUDED).filter((k) => !keys.includes(k))).toEqual([]);
	});

	it('no shell or palette string contains a word the e2e locators look for', () => {
		const hits: string[] = [];
		for (const key of keys) {
			if (key in EXCLUDED) continue;
			for (const text of texts(catalog[key])) {
				const lower = text.toLowerCase();
				for (const word of BANNED)
					if (lower.includes(word.toLowerCase())) hits.push(`${key}: "${text}" contains ${word}`);
			}
		}
		expect(hits).toEqual([]);
	});

	it('the check catches a banned word', () => {
		expect(texts('Save view').some((t) => t.toLowerCase().includes('save'))).toBe(true);
		expect(texts([{ match: { 'n=one': 'One line' } }])).toEqual(['One line']);
	});
});
