import { describe, expect, it } from 'vitest';
import { matchRule, matches } from '#lib/server/services/match.ts';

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
