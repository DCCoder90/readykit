import type { UnitsTable } from './schema';

/**
 * Seeded units. Base units: volume = mL, mass = g, length = m, energy = J, count = ea.
 * US customary units are used for imperial volume (gal, qt, fl oz).
 */
export const UNIT_SEED: readonly UnitsTable[] = [
	{ code: 'ea', dimension: 'count', to_base: 1, system: 'both' },
	{ code: 'mL', dimension: 'volume', to_base: 1, system: 'metric' },
	{ code: 'L', dimension: 'volume', to_base: 1000, system: 'metric' },
	{ code: 'fl oz', dimension: 'volume', to_base: 29.5735295625, system: 'imperial' },
	{ code: 'cup', dimension: 'volume', to_base: 236.5882365, system: 'imperial' },
	{ code: 'qt', dimension: 'volume', to_base: 946.352946, system: 'imperial' },
	{ code: 'gal', dimension: 'volume', to_base: 3785.411784, system: 'imperial' },
	{ code: 'g', dimension: 'mass', to_base: 1, system: 'metric' },
	{ code: 'kg', dimension: 'mass', to_base: 1000, system: 'metric' },
	{ code: 'oz', dimension: 'mass', to_base: 28.349523125, system: 'imperial' },
	{ code: 'lb', dimension: 'mass', to_base: 453.59237, system: 'imperial' },
	{ code: 'mm', dimension: 'length', to_base: 0.001, system: 'metric' },
	{ code: 'cm', dimension: 'length', to_base: 0.01, system: 'metric' },
	{ code: 'm', dimension: 'length', to_base: 1, system: 'metric' },
	{ code: 'in', dimension: 'length', to_base: 0.0254, system: 'imperial' },
	{ code: 'ft', dimension: 'length', to_base: 0.3048, system: 'imperial' },
	{ code: 'J', dimension: 'energy', to_base: 1, system: 'metric' },
	{ code: 'Wh', dimension: 'energy', to_base: 3600, system: 'both' },
	{ code: 'kWh', dimension: 'energy', to_base: 3600000, system: 'both' },
	{ code: 'kcal', dimension: 'energy', to_base: 4184, system: 'both' }
];
