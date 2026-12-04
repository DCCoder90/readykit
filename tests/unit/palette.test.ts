import { describe, expect, it } from 'vitest';
import {
	HIT_ICON,
	PALETTE_KINDS,
	allResultsHref,
	filterCommands,
	highlight,
	paletteCommands,
	viewCommands,
	type Command
} from '../../src/lib/palette.ts';
import { landingViewId, viewLanding } from '../../src/lib/views.ts';
import type { NavContext } from '../../src/lib/nav.ts';
import { ICONS } from '../../src/lib/icons.ts';
import { matchesTokens, queryTokens } from '../../src/lib/text.ts';

const owner: NavContext = { collectionId: 'c1', role: 'owner', isAdmin: false };
const viewer: NavContext = { collectionId: 'c1', role: 'viewer', isAdmin: false };
const none: NavContext = { collectionId: null, role: null, isAdmin: true };
const ids = (cs: Command[]) => cs.map((c) => c.id);

describe('paletteCommands', () => {
	it('lists the actions first, then every other page once', () => {
		const cs = paletteCommands(owner, true);
		expect(ids(cs.filter((c) => c.group === 'actions'))).toEqual([
			'new-item',
			'new-location',
			'scan',
			'shopping',
			'theme',
			'appearance'
		]);
		expect(new Set(ids(cs)).size).toBe(cs.length);
		const pages = ids(cs.filter((c) => c.group === 'pages'));
		expect(pages).toContain('collection_settings');
		expect(pages).not.toContain('admin');
		expect(cs.find((c) => c.id === 'new-item')?.href).toBe('/c/c1/items/new');
		expect(cs.find((c) => c.id === 'kits')?.href).toBe('/c/c1/items?kits=1');
		expect(cs.find((c) => c.id === 'theme')).toMatchObject({ run: 'theme' });
		expect(cs.find((c) => c.id === 'theme')?.href).toBeUndefined();
	});

	it('follows the role: no create actions for viewers, no owner pages', () => {
		const got = ids(paletteCommands(viewer, false));
		expect(got).not.toContain('new-item');
		expect(got).not.toContain('new-location');
		expect(got).not.toContain('collection_settings');
		expect(got).toContain('scan');
	});

	it('offers only global pages outside a collection', () => {
		expect(ids(paletteCommands(none, true))).toEqual(['theme', 'appearance', 'settings', 'admin']);
	});

	it('filters by every word of the label, as word prefixes', () => {
		const cs = paletteCommands(owner, true);
		const label = (c: Command) => (c.id === 'new-location' ? 'Add location' : c.id);
		expect(ids(filterCommands(cs, queryTokens('add loc'), label))).toEqual(['new-location']);
		expect(ids(filterCommands(cs, queryTokens('cation'), label))).toEqual([]);
		expect(filterCommands(cs, [], label)).toHaveLength(cs.length);
	});
});

describe('highlight', () => {
	const marked = (t: string, q: string) =>
		highlight(t, queryTokens(q))
			.filter((s) => s.hit)
			.map((s) => s.text);

	it('marks the matched word prefixes and keeps the text intact', () => {
		expect(marked('LED Flashlight', 'fla')).toEqual(['Fla']);
		expect(marked('Head lamp, head torch', 'hea to')).toEqual(['Hea', 'hea', 'to']);
		expect(marked('Crème brûlée', 'creme')).toEqual(['Crème']);
		const parts = highlight('A-B c', queryTokens('b'));
		expect(parts.map((p) => p.text).join('')).toBe('A-B c');
		expect(highlight('Water', [])).toEqual([{ text: 'Water', hit: false }]);
	});

	it('marks the longest matching token', () => {
		expect(marked('Batteries', 'b batt')).toEqual(['Batt']);
	});
});

describe('palette helpers', () => {
	it('has an icon for every record kind', () => {
		for (const k of PALETTE_KINDS) expect(ICONS[HIT_ICON[k]]).toBeDefined();
	});

	it('matches like the search engines (AND, prefix, accents)', () => {
		expect(matchesTokens('Émergency kit', queryTokens('emerg'))).toBe(true);
		expect(matchesTokens('Émergency kit', queryTokens('emerg bag'))).toBe(false);
	});

	it('links Ctrl+Enter to the items list', () => {
		expect(allResultsHref('c1', ' head lamp ')).toBe('/c/c1/items?q=head+lamp');
	});
});

describe('saved views in the palette and as landing pages', () => {
	it('lists views with their own titles and links, filtered like the other commands', () => {
		const cmds = viewCommands([
			{ id: 'v1', name: 'Low water', href: '/c/c1/items?q=water' },
			{ id: 'v2', name: 'Kits', href: '/c/c1/items?kits=1' }
		]);
		expect(cmds[0]).toEqual({
			id: 'view:v1',
			group: 'views',
			icon: 'view',
			label: 'Low water',
			href: '/c/c1/items?q=water'
		});
		expect(cmds[0].icon in ICONS).toBe(true);
		expect(filterCommands(cmds, queryTokens('wat'), (c) => c.label).map((c) => c.id)).toEqual([
			'view:v1'
		]);
	});

	it('round-trips view:<id> landing values', () => {
		expect(landingViewId(viewLanding('abc'))).toBe('abc');
		expect(landingViewId('view:')).toBeNull();
		expect(landingViewId('items')).toBeNull();
	});
});
