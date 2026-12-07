import { describe, expect, it } from 'vitest';
import { isValidTimeZone, timeZoneOptions } from '../../src/lib/dates.ts';

describe('time zone options', () => {
	it('offers UTC first, once, alongside the IANA zones', () => {
		const zones = timeZoneOptions();
		expect(zones[0]).toBe('UTC');
		expect(zones.filter((z) => z === 'UTC')).toHaveLength(1);
		expect(zones).toContain('America/Chicago');
		expect(zones).toContain('Europe/Berlin');
	});

	it('every option is accepted when a collection is saved', () => {
		for (const z of timeZoneOptions()) expect(isValidTimeZone(z), z).toBe(true);
	});
});
