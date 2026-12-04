import { describe, expect, it } from 'vitest';
import {
	addTagValues,
	cleanTagName,
	newTagValue,
	parseTagValue,
	splitTagText,
	tagKey,
	valueForName
} from '../../src/lib/tags.ts';

const TAGS = [
	{ id: 't1', name: 'Café' },
	{ id: 't2', name: 'First aid' }
];

describe('tag values', () => {
	it('splits comma-separated text, trimming and collapsing whitespace', () => {
		expect(splitTagText('  water ,  first   aid,, ,')).toEqual(['water', 'first aid']);
		expect(splitTagText('')).toEqual([]);
		expect(splitTagText(null)).toEqual([]);
	});

	it('drops names that are the same tag (case, accents, punctuation)', () => {
		expect(splitTagText('Cafe, café, CAFÉ, first-aid, First aid')).toEqual(['Cafe', 'first-aid']);
		expect(tagKey(' Café ')).toBe('cafe');
		expect(tagKey('!!!')).toBe('!!!');
		expect(cleanTagName('  a \t b  ')).toBe('a b');
	});

	it('reads ids and new: values', () => {
		expect(parseTagValue('t1')).toEqual({ id: 't1' });
		expect(parseTagValue('new:  Rain  gear ')).toEqual({ name: 'Rain gear' });
		expect(parseTagValue('new:   ')).toBeNull();
		expect(parseTagValue('  ')).toBeNull();
		expect(newTagValue(' Rain  gear ')).toBe('new:Rain gear');
	});

	it('maps a typed name to the existing tag, or a new value', () => {
		expect(valueForName('cafe', TAGS)).toBe('t1');
		expect(valueForName('FIRST-AID', TAGS)).toBe('t2');
		expect(valueForName('Rope', TAGS)).toBe('new:Rope');
	});

	it('adds chips without duplicates', () => {
		expect(
			addTagValues(['t1'], ['t1', 'new:cafe', 'new:Rope', 'new:rope', 't2', ''], TAGS)
		).toEqual(['t1', 'new:Rope', 't2']);
		expect(addTagValues([], ['unknown-id', 'unknown-id'], TAGS)).toEqual(['unknown-id']);
	});
});
