import { describe, expect, it } from 'vitest';
import {
	groupRule,
	matchRule,
	matches,
	matchesGroup,
	parseStoredGroupRule
} from '#lib/server/services/match.ts';

describe('match rules (template lines, rule groups)', () => {
	const item = { name: 'LED Flashlight (AA)', category_id: 'cat-light', tagIds: ['t-edc', 't-aa'] };

	it('matches by tag, category and name (case- and accent-insensitive), all criteria together', () => {
		expect(matches({ tag: 't-edc' }, item)).toBe(true);
		expect(matches({ tag: 't-none' }, item)).toBe(false);
		expect(matches({ category: 'cat-light' }, item)).toBe(true);
		expect(matches({ nameContains: 'flashlight' }, item)).toBe(true);
		expect(matches({ nameContains: 'FLÁSHLIGHT' }, item)).toBe(true);
		expect(matches({ nameContains: 'lantern' }, item)).toBe(false);
		expect(matches({ tag: 't-aa', nameContains: 'flash' }, item)).toBe(true);
		expect(matches({ tag: 't-aa', category: 'other' }, item)).toBe(false);
	});

	it('validates rules: at least one criterion, trimmed text', () => {
		expect(matchRule.safeParse({}).success).toBe(false);
		expect(matchRule.safeParse({ nameContains: '   ' }).success).toBe(false);
		expect(matchRule.parse({ nameContains: '  flash ', tag: '' })).toEqual({
			nameContains: 'flash'
		});
	});
});

describe('group rules (several conditions, is / is not, all / any)', () => {
	const item = { name: 'LED Flashlight (AA)', category_id: 'cat-light', tagIds: ['t-a', 't-b'] };
	const tag = (value: string, negate = false) => ({ field: 'tag' as const, negate, value });
	const cat = (value: string, negate = false) => ({ field: 'category' as const, negate, value });

	it('all: tag A and tag B and not category C', () => {
		const rule = { mode: 'all' as const, conditions: [tag('t-a'), tag('t-b'), cat('cat-c', true)] };
		expect(matchesGroup(rule, item)).toBe(true);
		expect(matchesGroup(rule, { ...item, category_id: 'cat-c' })).toBe(false);
		expect(matchesGroup(rule, { ...item, tagIds: ['t-a'] })).toBe(false);
		// no category at all counts as "not category C"
		expect(matchesGroup(rule, { ...item, category_id: null })).toBe(true);
	});

	it('any: at least one condition', () => {
		const rule = { mode: 'any' as const, conditions: [tag('t-x'), cat('cat-light')] };
		expect(matchesGroup(rule, item)).toBe(true);
		expect(matchesGroup({ ...rule, conditions: [tag('t-x'), tag('t-a', true)] }, item)).toBe(false);
	});

	it('name conditions ignore case and accents, and can be negated', () => {
		const c = (negate: boolean) => ({ field: 'name' as const, negate, value: 'FLÁSHLIGHT' });
		expect(matchesGroup({ mode: 'all', conditions: [c(false)] }, item)).toBe(true);
		expect(matchesGroup({ mode: 'all', conditions: [c(true)] }, item)).toBe(false);
	});

	it('validates: drops blanks and duplicates, needs 1 to 20 conditions', () => {
		expect(
			groupRule.parse({
				mode: 'any',
				conditions: [tag(' t-a '), tag(''), tag('t-a'), { field: 'name', negate: '1', value: 'x' }]
			})
		).toEqual({
			mode: 'any',
			conditions: [tag('t-a'), { field: 'name', negate: true, value: 'x' }]
		});
		expect(groupRule.safeParse({ mode: 'all', conditions: [tag('')] }).success).toBe(false);
		expect(groupRule.safeParse({}).success).toBe(false);
		const many = Array.from({ length: 21 }, (_, i) => tag(`t-${i}`));
		expect(groupRule.safeParse({ mode: 'all', conditions: many }).success).toBe(false);
		expect(
			groupRule.safeParse({ mode: 'all', conditions: [{ field: 'colour', value: 'x' }] }).success
		).toBe(false);
	});

	it('reads the older single-rule shape as "all" of its criteria', () => {
		expect(groupRule.parse({ tag: 't-a', nameContains: ' flash ' })).toEqual({
			mode: 'all',
			conditions: [tag('t-a'), { field: 'name', negate: false, value: 'flash' }]
		});
		expect(parseStoredGroupRule(JSON.stringify({ category: 'cat-light' }))).toEqual({
			mode: 'all',
			conditions: [cat('cat-light')]
		});
		expect(parseStoredGroupRule('not json')).toBeNull();
		expect(parseStoredGroupRule(null)).toBeNull();
	});
});
