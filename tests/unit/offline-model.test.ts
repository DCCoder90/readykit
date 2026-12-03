import { describe, expect, it } from 'vitest';
import {
	contentsOf,
	itemPlace,
	normalize,
	overview,
	parseRoute,
	searchItems
} from '#lib/offline/model.ts';
import type { SnapshotCollection, SnapshotItem } from '#lib/snapshot.ts';

const item = (p: Partial<SnapshotItem> & { id: string; name: string }): SnapshotItem => ({
	purpose: null,
	notes: null,
	category: null,
	tags: [],
	location_id: null,
	parent_item_id: null,
	unit: 'ea',
	tracking: 'simple',
	qty: 1,
	min_quantity: null,
	status: 'active',
	is_kit: false,
	restock_flag: false,
	needs_first_test: false,
	total: null,
	...p
});

const col: SnapshotCollection = {
	id: 'c1',
	name: 'Home',
	timezone: 'Pacific/Auckland',
	role: 'owner',
	soon_days: 14,
	locations: [
		{ id: 'L1', name: 'Garage', parent_id: null, description: null, label_slug: 'garage' },
		{ id: 'L2', name: 'Shelf', parent_id: 'L1', description: null, label_slug: 'shelf-1' }
	],
	items: [
		item({ id: 'k', name: 'Go bag', is_kit: true, location_id: 'L2' }),
		item({ id: 'a', name: 'Crème brûlée kit', parent_item_id: 'k', tags: ['dessert'] }),
		item({
			id: 'b',
			name: 'Water',
			location_id: 'L1',
			notes: 'Aquamira drops',
			tracking: 'batched'
		}),
		item({ id: 'r', name: 'Old radio', status: 'retired', location_id: 'L1', restock_flag: true }),
		item({ id: 'f', name: 'Fuel', category: 'Energy', restock_flag: true })
	],
	batches: [
		{ id: 'b1', item_id: 'b', quantity: 2, effective_expiry: '2026-12-20', vendor: null },
		{ id: 'b2', item_id: 'b', quantity: 1, effective_expiry: '2030-01-01', vendor: null }
	],
	points: [
		{
			id: 'p1',
			item_id: 'k',
			name: 'Check bag',
			checklist: null,
			interval_value: 6,
			interval_unit: 'months',
			next_due: '2026-12-01',
			last_done_on: null
		},
		{
			id: 'p2',
			item_id: 'b',
			name: 'Inspect',
			checklist: null,
			interval_value: null,
			interval_unit: null,
			next_due: '2026-12-10',
			last_done_on: null
		},
		{
			id: 'p3',
			item_id: 'b',
			name: 'Later',
			checklist: null,
			interval_value: null,
			interval_unit: null,
			next_due: '2027-06-01',
			last_done_on: null
		}
	],
	kits: [{ item_id: 'k', status: 'due', template: null, lines: [] }],
	groups: [],
	shopping: [],
	attachments: []
};

describe('offline routing', () => {
	it('maps app paths (as redirected by the service worker) to offline views', () => {
		expect(parseRoute('')).toEqual({ view: 'home' });
		expect(parseRoute('#/')).toEqual({ view: 'home' });
		expect(parseRoute('#/c/c1')).toEqual({ view: 'collection', cid: 'c1' });
		expect(parseRoute('#/c/c1/items?q=water')).toEqual({ view: 'items', cid: 'c1', q: 'water' });
		expect(parseRoute('#/c/c1/items/b')).toEqual({ view: 'item', cid: 'c1', id: 'b' });
		expect(parseRoute('#/c/c1/items/b/points/p2/inspect')).toEqual({
			view: 'item',
			cid: 'c1',
			id: 'b'
		});
		expect(parseRoute('#/c/c1/items/new')).toEqual({ view: 'items', cid: 'c1', q: '' });
		expect(parseRoute('#/c/c1/locations')).toEqual({ view: 'locations', cid: 'c1' });
		expect(parseRoute('#/c/c1/locations/L2/edit')).toEqual({
			view: 'location',
			cid: 'c1',
			id: 'L2'
		});
		expect(parseRoute('#/c/c1/shopping')).toEqual({ view: 'shopping', cid: 'c1' });
		expect(parseRoute('#/c/c1/groups/g1')).toEqual({ view: 'groups', cid: 'c1' });
		expect(parseRoute('#/c/c1/trash')).toEqual({ view: 'collection', cid: 'c1' });
		expect(parseRoute('#/l/shelf-1')).toEqual({ view: 'label', slug: 'shelf-1' });
		expect(parseRoute('#/settings')).toEqual({ view: 'home' });
		expect(parseRoute('#/c/c%2F1/items/x%20y')).toEqual({ view: 'item', cid: 'c/1', id: 'x y' });
	});
});

describe('offline search and places', () => {
	it('matches name, notes, tags, category and place, ignoring case and accents', () => {
		expect(normalize('Crème BRÛLÉE')).toBe('creme brulee');
		const ids = (q: string) => searchItems(col, q).map((i) => i.id);
		expect(ids('creme')).toEqual(['a']);
		expect(ids('aquamira')).toEqual(['b']);
		expect(ids('DESSERT')).toEqual(['a']);
		expect(ids('energy')).toEqual(['f']);
		expect(ids('shelf')).toEqual(['k', 'a']); // in the shelf, and inside a kit on the shelf
		expect(ids('')).toHaveLength(5);
		expect(ids('nothing like this')).toEqual([]);
	});

	it('describes where an item is', () => {
		expect(itemPlace(col, col.items[1])).toEqual(['Garage', 'Shelf', 'Go bag']);
		expect(itemPlace(col, col.items[2])).toEqual(['Garage']);
		expect(itemPlace(col, col.items[4])).toEqual([]);
		expect(contentsOf(col, 'k').map((i) => i.id)).toEqual(['a']);
	});
});

describe('offline overview', () => {
	it('evaluates due and expiry against the collection’s today', () => {
		// 2026-12-08 22:00 UTC is already 12-09 in Auckland
		const o = overview(col, new Date('2026-12-08T22:00:00Z'));
		expect(o.today).toBe('2026-12-09');
		expect(o.overdue.map((p) => p.id)).toEqual(['p1']);
		expect(o.dueSoon.map((p) => p.id)).toEqual(['p2']);
		expect(o.expiring.map((b) => b.id)).toEqual(['b1']);
		expect(o.kits.map((k) => k.item_id)).toEqual(['k']);
		expect(o.restock.map((i) => i.id)).toEqual(['f']); // retired items are left out
	});
});
