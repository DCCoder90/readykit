import { describe, expect, it } from 'vitest';
import {
	nextSort,
	parseItemQuery,
	toListOptions,
	toQueryString,
	withQuery
} from '../../src/lib/server/item-filters.ts';

describe('item query', () => {
	it('an empty query is the unfiltered list', () => {
		const q = parseItemQuery('');
		expect(q).toEqual({ filters: { q: '', kits: false } });
		expect(toQueryString(q)).toBe('');
	});

	it('is canonical: parameter order, defaults and junk do not matter', () => {
		const a = parseItemQuery(
			'?sort=updated&dir=desc&kits=true&q=%20%20water%20%20jug &x=1&status=retired&attention=overdue&tag=t1'
		);
		const b = parseItemQuery(
			new URLSearchParams('attention=overdue&tag=t1&status=retired&kits=1&q=water jug&sort=updated')
		);
		expect(a).toEqual(b);
		expect(toQueryString(a)).toBe(
			'q=water+jug&tag=t1&status=retired&kits=1&attention=overdue&sort=updated'
		);
		// round trip
		expect(parseItemQuery(toQueryString(a))).toEqual(a);
	});

	it('drops invalid values', () => {
		const q = parseItemQuery(
			'status=lost&attention=soon&sort=price&dir=up&location=a%20b&category=&kits=yes'
		);
		expect(q).toEqual({ filters: { q: '', kits: false } });
		expect(parseItemQuery(`q=${'x'.repeat(500)}`).filters.q).toHaveLength(200);
	});

	it('keeps a non-default direction', () => {
		const q = parseItemQuery('sort=name&dir=desc');
		expect(q.sort).toEqual({ key: 'name', dir: 'desc' });
		expect(toQueryString(q)).toBe('sort=name&dir=desc');
		expect(parseItemQuery('sort=updated').sort).toEqual({ key: 'updated', dir: 'desc' });
		expect(toQueryString(parseItemQuery('sort=updated&dir=asc'))).toBe('sort=updated&dir=asc');
	});

	it('header links toggle the direction; chips drop one filter', () => {
		const q = parseItemQuery('q=rice&kits=1&location=L1&sort=quantity');
		expect(nextSort(q, 'quantity')).toEqual({ key: 'quantity', dir: 'desc' });
		expect(nextSort(q, 'updated')).toEqual({ key: 'updated', dir: 'desc' });
		expect(toQueryString(withQuery(q, { drop: 'q' }))).toBe('location=L1&kits=1&sort=quantity');
		expect(toQueryString(withQuery(q, { drop: 'kits' }))).toBe('q=rice&location=L1&sort=quantity');
		expect(toQueryString(withQuery(q, { drop: 'location', sort: null }))).toBe('q=rice&kits=1');
		expect(q.filters.location).toBe('L1'); // not mutated
	});

	it('maps to listItems options', () => {
		expect(toListOptions(parseItemQuery('attention=restock&sort=due'), 50)).toEqual({
			q: undefined,
			locationId: undefined,
			subtree: true,
			categoryId: undefined,
			tagId: undefined,
			status: undefined,
			kitsOnly: false,
			attention: 'restock',
			sort: { key: 'due', dir: 'asc' },
			limit: 50
		});
	});
});
