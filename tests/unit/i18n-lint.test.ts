import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { checkSource } from '../../scripts/check-i18n.js';

const check = checkSource;

describe('hard-coded UI string check', () => {
	it('flags every hard-coded string in the bad fixture', () => {
		const code = fs.readFileSync('tests/fixtures/i18n/bad/Bad.svelte', 'utf8');
		const texts = check(code, 'Bad.svelte').map((p) => p.text);
		expect(texts).toEqual([
			'Hard-coded heading',
			'placeholder="Search items"',
			'alt="A photo"',
			'aria-label="Close dialog"',
			'Too many clicks'
		]);
	});

	it('accepts catalog messages, symbols, numbers and explicit ignores', () => {
		const code = fs.readFileSync('tests/fixtures/i18n/good/Good.svelte', 'utf8');
		expect(check(code, 'Good.svelte')).toEqual([]);
	});

	// spawns two node processes; under a loaded coverage run that can take longer than 5 s
	it('exits non-zero from the CLI on the bad fixture (this is what `npm run lint` runs)', () => {
		let status = 0;
		try {
			execFileSync(process.execPath, ['scripts/check-i18n.js', 'tests/fixtures/i18n/bad'], {
				stdio: 'pipe'
			});
		} catch (e) {
			status = (e as { status: number }).status;
		}
		expect(status).toBe(1);
		expect(() =>
			execFileSync(process.execPath, ['scripts/check-i18n.js', 'tests/fixtures/i18n/good'], {
				stdio: 'pipe'
			})
		).not.toThrow();
	}, 30_000);

	it('passes on the real source tree', () => {
		expect(() =>
			execFileSync(process.execPath, ['scripts/check-i18n.js', 'src'], { stdio: 'pipe' })
		).not.toThrow();
	});
});
