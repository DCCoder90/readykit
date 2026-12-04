/** LOG_LEVEL: readykit logs through console; levels below the configured one are silenced. */
const ORDER = ['debug', 'info', 'warn', 'error'] as const;
export type LogLevel = (typeof ORDER)[number];

export function applyLogLevel(level: LogLevel, c: Pick<Console, LogLevel | 'log'> = console): void {
	const min = ORDER.indexOf(level);
	const noop = () => {};
	if (min > 0) c.debug = noop;
	if (min > 1) c.info = c.log = noop;
	if (min > 2) c.warn = noop;
}
