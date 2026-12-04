import { describe, expect, it } from 'vitest';
import {
	applyNavPrefs,
	cleanNav,
	currentNavId,
	landingChoices,
	landingHref,
	moveNav,
	NAV_ITEMS,
	navHref,
	navItem,
	orderedIds,
	orderedSections,
	type NavContext
} from '../../src/lib/nav.ts';
import { ICONS } from '../../src/lib/icons.ts';

const C = 'c1';
const owner: NavContext = { collectionId: C, role: 'owner', isAdmin: false };
const viewer: NavContext = { collectionId: C, role: 'viewer', isAdmin: false };
const admin: NavContext = { collectionId: C, role: 'editor', isAdmin: true };
const none: NavContext = { collectionId: null, role: null, isAdmin: false };
const empty = { order: [], hidden: [], pinned: [] };
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
const url = (href: string) => new URL(href, 'http://x');

describe('NAV_ITEMS', () => {
	it('has unique ids and known icons', () => {
		expect(new Set(ids([...NAV_ITEMS])).size).toBe(NAV_ITEMS.length);
		for (const i of NAV_ITEMS) expect(ICONS[i.icon]).toBeDefined();
	});
	it('builds hrefs for collection and global entries', () => {
		expect(navHref(navItem('home')!, owner)).toBe('/c/c1');
		expect(navHref(navItem('kits')!, owner)).toBe('/c/c1/items?kits=1');
		expect(navHref(navItem('appearance')!, owner)).toBe('/settings/appearance');
	});
});

describe('visibility', () => {
	it('applies role rules', () => {
		const all = (ctx: NavContext) => ids(orderedSections(ctx, empty).flatMap((s) => s.items));
		expect(all(owner)).toContain('collection_settings');
		expect(all(viewer)).not.toContain('collection_settings');
		expect(all(owner)).not.toContain('admin');
		expect(all(admin)).toContain('admin');
	});
	it('without a collection only shows global entries', () => {
		const s = orderedSections(none, empty);
		expect(ids(s)).toEqual(['account']);
		expect(ids(s[0].items)).toEqual(['settings', 'appearance']);
	});
});

describe('applyNavPrefs', () => {
	it('defaults to the registry order in four sections', () => {
		const model = applyNavPrefs(owner, empty);
		expect(model.pinned).toEqual([]);
		expect(ids(model.sections)).toEqual(['inventory', 'plan', 'organize', 'account']);
		expect(ids(model.sections[0].items)).toEqual([
			'home',
			'items',
			'locations',
			'scan',
			'shopping'
		]);
	});
	it('hides entries but never the fixed ones', () => {
		const model = applyNavPrefs(owner, { ...empty, hidden: ['trash', 'home', 'settings'] });
		const shown = ids(model.sections.flatMap((s) => s.items));
		expect(shown).not.toContain('trash');
		expect(shown).toContain('home');
		expect(shown).toContain('settings');
	});
	it('drops a section whose entries are all hidden', () => {
		const model = applyNavPrefs(owner, {
			...empty,
			hidden: ['taxonomy', 'labels', 'history', 'trash']
		});
		expect(ids(model.sections)).not.toContain('organize');
	});
	it('puts pinned entries first, in pin order, and not again in their section', () => {
		const model = applyNavPrefs(owner, { ...empty, pinned: ['trash', 'groups', 'nope'] });
		expect(ids(model.pinned)).toEqual(['trash', 'groups']);
		expect(ids(model.sections.flatMap((s) => s.items))).not.toContain('groups');
	});
	it('a hidden entry is not pinned', () => {
		const model = applyNavPrefs(owner, { ...empty, pinned: ['trash'], hidden: ['trash'] });
		expect(model.pinned).toEqual([]);
	});
	it('follows the saved order, unknown ids ignored, new entries appended', () => {
		const model = applyNavPrefs(owner, { ...empty, order: ['shopping', 'bogus', 'items'] });
		expect(ids(model.sections[0].items)).toEqual([
			'shopping',
			'items',
			'home',
			'locations',
			'scan'
		]);
	});
});

describe('moveNav', () => {
	it('swaps with the neighbour in the same section', () => {
		const order = moveNav(owner, [], 'items', 'up');
		expect(order.slice(0, 2)).toEqual(['items', 'home']);
		expect(orderedIds(order)).toHaveLength(NAV_ITEMS.length);
	});
	it('does not cross a section boundary', () => {
		expect(moveNav(owner, [], 'shopping', 'down')).toEqual(orderedIds([]));
		expect(moveNav(owner, [], 'groups', 'up')).toEqual(orderedIds([]));
	});
	it('skips entries the user cannot see', () => {
		// for a viewer, appearance is followed by nothing visible (admin is hidden)
		expect(moveNav(viewer, [], 'appearance', 'down')).toEqual(orderedIds([]));
		// for a viewer, settings' upper neighbour is not collection_settings (owner only)
		expect(moveNav(viewer, [], 'settings', 'up')).toEqual(orderedIds([]));
	});
	it('ignores unknown ids', () => {
		expect(moveNav(owner, ['items'], 'bogus', 'up')).toEqual(orderedIds(['items']));
	});
});

describe('cleanNav', () => {
	it('drops unknown ids, duplicates and fixed entries from hidden', () => {
		expect(
			cleanNav({ order: ['a', 'items', 'items'], hidden: ['home', 'trash'], pinned: ['x', 'scan'] })
		).toEqual({ order: ['items'], hidden: ['trash'], pinned: ['scan'] });
	});
});

describe('currentNavId', () => {
	it('picks the most specific entry', () => {
		expect(currentNavId(owner, url('/c/c1'))).toBe('home');
		expect(currentNavId(owner, url('/c/c1/items'))).toBe('items');
		expect(currentNavId(owner, url('/c/c1/items/abc'))).toBe('items');
		expect(currentNavId(owner, url('/c/c1/items?kits=1'))).toBe('kits');
		expect(currentNavId(owner, url('/c/c1/settings'))).toBe('collection_settings');
		expect(currentNavId(owner, url('/settings'))).toBe('settings');
		expect(currentNavId(owner, url('/settings/appearance'))).toBe('appearance');
		expect(currentNavId(owner, url('/c/c1/more'))).toBeNull();
		expect(currentNavId(owner, url('/c/c1/itemsx'))).toBeNull();
	});
});

describe('landing', () => {
	it('offers collection pages the user can see', () => {
		const choices = ids(landingChoices(owner));
		expect(choices).toContain('items');
		expect(choices).toContain('kits');
		expect(choices).not.toContain('home');
		expect(landingChoices(none)).toEqual([]);
	});
	it('resolves to a URL, or null for the dashboard and anything unknown', () => {
		expect(landingHref('dashboard', owner)).toBeNull();
		expect(landingHref('shopping', owner)).toBe('/c/c1/shopping');
		expect(landingHref('kits', owner)).toBe('/c/c1/items?kits=1');
		expect(landingHref('trash', owner)).toBeNull(); // not a landing page
		expect(landingHref('bogus', owner)).toBeNull();
	});
});
