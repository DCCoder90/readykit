import { describe, expect, it } from 'vitest';
import { applyLogLevel, type LogLevel } from '#lib/server/log.ts';

const fake = () => {
	const seen: string[] = [];
	const c = {
		debug: () => seen.push('debug'),
		info: () => seen.push('info'),
		log: () => seen.push('log'),
		warn: () => seen.push('warn'),
		error: () => seen.push('error')
	};
	return { c, seen };
};

describe('LOG_LEVEL', () => {
	it.each<[LogLevel, string[]]>([
		['debug', ['debug', 'info', 'log', 'warn', 'error']],
		['info', ['info', 'log', 'warn', 'error']],
		['warn', ['warn', 'error']],
		['error', ['error']]
	])('%s keeps %j', (level, kept) => {
		const { c, seen } = fake();
		applyLogLevel(level, c);
		c.debug();
		c.info();
		c.log();
		c.warn();
		c.error();
		expect(seen).toEqual(kept);
	});
});
