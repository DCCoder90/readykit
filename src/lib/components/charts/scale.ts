/** Small helpers shared by the inline-SVG charts. */

/** A clean axis for counts: a 1/2/5 step giving about `target` intervals, and its top value. */
export function niceScale(max: number, target = 4): { max: number; step: number; ticks: number[] } {
	const m = Math.max(0, max);
	let step = 1;
	if (m > target) {
		const raw = m / target;
		const pow = 10 ** Math.floor(Math.log10(raw));
		step = [1, 2, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? 10 * pow;
	}
	const top = Math.max(step, Math.ceil(m / step) * step);
	const ticks: number[] = [];
	for (let t = 0; t <= top + step / 2; t += step) ticks.push(t);
	return { max: top, step, ticks };
}

/**
 * A column with a rounded data end (radius `r`) and a square baseline. `y` is the top, `h` the
 * height; nothing is drawn for a zero height.
 */
export function columnPath(x: number, y: number, w: number, h: number, r = 4): string {
	if (h <= 0 || w <= 0) return '';
	const k = Math.min(r, w / 2, h);
	return (
		`M${x},${y + h}V${y + k}` +
		`A${k},${k} 0 0 1 ${x + k},${y}H${x + w - k}` +
		`A${k},${k} 0 0 1 ${x + w},${y + k}V${y + h}Z`
	);
}

/** An annular sector from angle `a0` to `a1` (radians, 0 = 12 o'clock, clockwise). */
export function arcPath(cx: number, cy: number, r: number, inner: number, a0: number, a1: number) {
	const pt = (rad: number, a: number) => [cx + rad * Math.sin(a), cy - rad * Math.cos(a)];
	const large = a1 - a0 > Math.PI ? 1 : 0;
	const [x0, y0] = pt(r, a0);
	const [x1, y1] = pt(r, a1);
	const [x2, y2] = pt(inner, a1);
	const [x3, y3] = pt(inner, a0);
	return (
		`M${x0},${y0}A${r},${r} 0 ${large} 1 ${x1},${y1}` +
		`L${x2},${y2}A${inner},${inner} 0 ${large} 0 ${x3},${y3}Z`
	);
}

/** Which positions get an x-axis label: first, middle and last (deduplicated). */
export function edgeTicks(n: number): number[] {
	if (n <= 0) return [];
	return [...new Set([0, Math.floor((n - 1) / 2), n - 1])];
}
