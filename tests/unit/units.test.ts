import { describe, expect, it } from 'vitest';
import {
	convert,
	countableAmount,
	fromBase,
	sumByUnit,
	dimensionOf,
	findUnit,
	itemAmount,
	toSystem
} from '#lib/server/services/units.ts';

describe('unit conversion', () => {
	it('converts gallons, litres and fluid ounces', () => {
		expect(convert(1, 'gal', 'L')).toBeCloseTo(3.785412, 6);
		expect(convert(1, 'L', 'gal')).toBeCloseTo(0.264172, 6);
		expect(convert(1, 'gal', 'fl oz')).toBeCloseTo(128, 6);
		expect(convert(16.9, 'fl oz', 'mL')).toBeCloseTo(499.79, 2);
		expect(convert(500, 'mL', 'L')).toBe(0.5);
	});

	it('converts pounds and kilograms', () => {
		expect(convert(1, 'kg', 'lb')).toBeCloseTo(2.204623, 6);
		expect(convert(10, 'lb', 'kg')).toBeCloseTo(4.535924, 6);
		expect(convert(16, 'oz', 'lb')).toBeCloseTo(1, 9);
	});

	it('refuses to convert across dimensions or unknown units', () => {
		expect(convert(1, 'gal', 'kg')).toBeUndefined();
		expect(convert(1, 'bottle', 'L')).toBeUndefined();
	});

	it('looks units up case-insensitively', () => {
		expect(findUnit('GAL')?.code).toBe('gal');
		expect(findUnit('Fl Oz')?.code).toBe('fl oz');
		expect(dimensionOf('kWh')).toBe('energy');
		expect(findUnit('')).toBeUndefined();
	});

	it('computes an item amount from quantity × size, or a measurable counting unit', () => {
		expect(itemAmount({ quantity: 24, unit: 'bottle', size_amount: 0.5, size_unit: 'L' })).toEqual({
			amount: 12,
			unit: 'L',
			dimension: 'volume'
		});
		expect(itemAmount({ quantity: 2.5, unit: 'gal', size_amount: null, size_unit: null })).toEqual({
			amount: 2.5,
			unit: 'gal',
			dimension: 'volume'
		});
		expect(
			itemAmount({ quantity: 3, unit: 'ea', size_amount: null, size_unit: null })
		).toBeUndefined();
		expect(
			itemAmount({ quantity: 3, unit: 'can', size_amount: null, size_unit: null })
		).toBeUndefined();
	});
});

describe('metric / imperial display', () => {
	it('keeps a unit that is already in the viewer system', () => {
		expect(toSystem(3, 'gal', 'imperial')).toEqual({ amount: 3, unit: 'gal' });
		expect(toSystem(750, 'mL', 'metric')).toEqual({ amount: 750, unit: 'mL' });
	});
	it('converts to a readable unit of the other system', () => {
		expect(toSystem(10, 'L', 'imperial')).toEqual({ amount: 2.641721, unit: 'gal' });
		expect(toSystem(0.5, 'L', 'imperial')).toEqual({ amount: 16.907011, unit: 'fl oz' });
		expect(toSystem(5, 'gal', 'metric')).toEqual({ amount: 18.927059, unit: 'L' });
		expect(toSystem(12, 'fl oz', 'metric')).toEqual({ amount: 354.882355, unit: 'mL' });
		expect(toSystem(2, 'kg', 'imperial')).toEqual({ amount: 4.409245, unit: 'lb' });
		expect(toSystem(200, 'g', 'imperial')).toEqual({ amount: 7.054792, unit: 'oz' });
		expect(toSystem(10, 'lb', 'metric')).toEqual({ amount: 4.535924, unit: 'kg' });
	});
	it('leaves shared units alone', () => {
		expect(toSystem(2000, 'kcal', 'imperial')).toEqual({ amount: 2000, unit: 'kcal' });
		expect(toSystem(100, 'Wh', 'imperial')).toEqual({ amount: 100, unit: 'Wh' });
		expect(toSystem(4, 'ea', 'metric')).toEqual({ amount: 4, unit: 'ea' });
	});
});

describe('totals by unit', () => {
	const item = (
		quantity: number,
		unit: string,
		size_amount: number | null = null,
		size_unit: string | null = null
	) => ({
		quantity,
		unit,
		size_amount,
		size_unit
	});

	it('shows a base amount at a readable magnitude in each system', () => {
		expect(fromBase(500, 'volume', 'metric')).toEqual({ amount: 500, unit: 'mL' });
		expect(fromBase(2500, 'volume', 'metric')).toEqual({ amount: 2.5, unit: 'L' });
		expect(fromBase(3785.411784, 'volume', 'imperial')).toEqual({ amount: 1, unit: 'gal' });
		expect(fromBase(453.59237, 'mass', 'imperial')).toEqual({ amount: 1, unit: 'lb' });
		expect(fromBase(12, 'count', 'imperial')).toEqual({ amount: 12, unit: 'ea' });
	});

	it('counts a known counting unit; refuses unknown sizes', () => {
		expect(countableAmount(item(12, 'ea'))).toEqual({ amount: 12, unit: 'ea', dimension: 'count' });
		expect(countableAmount(item(3, 'box'))).toBeUndefined();
		expect(countableAmount(item(3, 'ea', 2, 'buckets'))).toBeUndefined();
		expect(countableAmount(item(2, 'ea', 1, 'gal'))).toEqual({
			amount: 2,
			unit: 'gal',
			dimension: 'volume'
		});
	});

	it('adds per dimension, keeps unknown counting units apart, drops zeros', () => {
		expect(
			sumByUnit(
				[
					item(1, 'gal'),
					item(2, 'ea', 0.5, 'L'),
					item(3, 'box'),
					item(2, 'Box'),
					item(0, 'roll'),
					item(5, 'kg'),
					item(4, 'ea')
				],
				'metric'
			)
		).toEqual([
			{ amount: 4.785412, unit: 'L' },
			{ amount: 5, unit: 'kg' },
			{ amount: 4, unit: 'ea' },
			{ amount: 5, unit: 'box' }
		]);
		expect(sumByUnit([], 'metric')).toEqual([]);
	});
});
