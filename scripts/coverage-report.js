// Prints line coverage for the areas with a coverage requirement (services, notify).
// Usage: node scripts/coverage-report.js [coverage/coverage-summary.json]
import fs from 'node:fs';

const file = process.argv[2] ?? 'coverage/coverage-summary.json';
/** @typedef {Record<string, { lines: { covered: number, total: number, pct: number } }>} Summary */
// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- JSON from vitest; typed by the JSDoc cast
const summary = /** @type {Summary} */ (JSON.parse(fs.readFileSync(file, 'utf8')));

/** @param {RegExp} re */
function area(re) {
	let covered = 0;
	let total = 0;
	for (const [name, v] of Object.entries(summary)) {
		if (!re.test(name.replaceAll('\\', '/'))) continue;
		covered += v.lines.covered;
		total += v.lines.total;
	}
	return total ? `${((100 * covered) / total).toFixed(1)}% (${covered}/${total})` : 'n/a';
}

console.log(
	[
		`server total ${summary.total.lines.pct}%`,
		`services ${area(/server\/services\//)}`,
		`notify ${area(/server\/notify\//)}`
	].join(' | ')
);
