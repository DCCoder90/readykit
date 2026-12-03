/**
 * Unit conversion and metric/imperial display. The seeded `units` table and this module share the
 * same data (UNIT_SEED). Volumes use US customary units.
 */
import type { Dimension, UnitSystem, UnitsTable } from '../db/schema.ts';
import { UNIT_SEED } from '../db/units-seed.ts';
import { roundQty } from './qty.ts';

const BY_CODE = new Map<string, UnitsTable>(UNIT_SEED.map((u) => [u.code, u]));
const BY_LOWER = new Map<string, UnitsTable>(UNIT_SEED.map((u) => [u.code.toLowerCase(), u]));

export const UNIT_CODES = UNIT_SEED.map((u) => u.code);

/** Case-insensitive unit lookup ("Gal", "l", "FL OZ"). Unknown -> undefined. */
export function findUnit(code: string | null | undefined): UnitsTable | undefined {
	if (!code) return undefined;
	return BY_CODE.get(code) ?? BY_LOWER.get(code.trim().toLowerCase());
}

export function dimensionOf(code: string | null | undefined): Dimension | undefined {
	return findUnit(code)?.dimension;
}

/** Convert an amount between units of the same dimension; undefined if not convertible. */
export function convert(amount: number, from: string, to: string): number | undefined {
	const f = findUnit(from);
	const t = findUnit(to);
	if (!f || !t || f.dimension !== t.dimension) return undefined;
	return roundQty((amount * f.to_base) / t.to_base);
}

export const toBase = (amount: number, unit: string): number | undefined => {
	const u = findUnit(unit);
	return u ? amount * u.to_base : undefined;
};

/**
 * The amount an item holds in total, as (amount, unit):
 *  - quantity × size when the item has a size with a known unit ("12 bottles × 0.5 L")
 *  - the quantity itself when the counting unit is a known measurable unit ("3 gal")
 *  - undefined otherwise (cannot be converted or added up)
 */
export function itemAmount(item: {
	quantity: number;
	unit: string;
	size_amount: number | null;
	size_unit: string | null;
}): { amount: number; unit: string; dimension: Dimension } | undefined {
	if (item.size_amount !== null && item.size_unit) {
		const u = findUnit(item.size_unit);
		if (u)
			return {
				amount: roundQty(item.quantity * item.size_amount),
				unit: u.code,
				dimension: u.dimension
			};
		return undefined;
	}
	const u = findUnit(item.unit);
	if (u && u.dimension !== 'count')
		return { amount: roundQty(item.quantity), unit: u.code, dimension: u.dimension };
	return undefined;
}

/** Ladder of display units per system and dimension, smallest first: [unit, use while below (in base)] */
const LADDERS: Record<UnitSystem, Partial<Record<Dimension, [string, number][]>>> = {
	metric: {
		volume: [
			['mL', 1000],
			['L', Infinity]
		],
		mass: [
			['g', 1000],
			['kg', Infinity]
		],
		length: [
			['cm', 1],
			['m', Infinity]
		],
		energy: [
			['Wh', 1000 * 3600],
			['kWh', Infinity]
		],
		count: [['ea', Infinity]]
	},
	imperial: {
		volume: [
			['fl oz', 3785.411784],
			['gal', Infinity]
		],
		mass: [
			['oz', 453.59237],
			['lb', Infinity]
		],
		length: [
			['in', 0.3048],
			['ft', Infinity]
		],
		energy: [
			['Wh', 1000 * 3600],
			['kWh', Infinity]
		],
		count: [['ea', Infinity]]
	}
};

/** Counterpart of a unit in the viewer's system at a readable magnitude. kcal stays kcal. */
export function toSystem(
	amount: number,
	unit: string,
	system: UnitSystem
): { amount: number; unit: string } {
	const u = findUnit(unit);
	if (!u) return { amount, unit };
	if (u.system === 'both' && u.dimension === 'energy' && u.code === 'kcal')
		return { amount, unit: u.code };
	if (u.system === system || (u.system === 'both' && u.dimension === 'count')) {
		// already in the viewer's system: keep the unit the person chose
		return { amount: roundQty(amount), unit: u.code };
	}
	const ladder = LADDERS[system][u.dimension];
	if (!ladder) return { amount, unit: u.code };
	const base = Math.abs(amount * u.to_base);
	const target = ladder.find(([, below]) => base < below)?.[0] ?? ladder[ladder.length - 1][0];
	return { amount: convert(amount, u.code, target) ?? amount, unit: target };
}

/** Same as toSystem, but always in the system's unit for a fixed display unit's dimension. */
export function displayIn(amount: number, unit: string, displayUnit: string, system: UnitSystem) {
	const inDisplay = convert(amount, unit, displayUnit);
	if (inDisplay === undefined) return undefined;
	return toSystem(inDisplay, displayUnit, system);
}
