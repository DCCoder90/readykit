/**
 * Decimal quantities are stored as double precision (DECISIONS D-06). Every arithmetic result is
 * rounded here, so repeated additions/subtractions never accumulate binary-float noise.
 */
export const QTY_DECIMALS = 6;
const F = 10 ** QTY_DECIMALS;

export function roundQty(n: number): number {
	const r = Math.round((n + Number.EPSILON) * F) / F;
	return Object.is(r, -0) ? 0 : r;
}
export const addQty = (...ns: number[]): number => roundQty(ns.reduce((a, b) => a + b, 0));
export const subQty = (a: number, b: number): number => roundQty(a - b);
export const mulQty = (a: number, b: number): number => roundQty(a * b);
