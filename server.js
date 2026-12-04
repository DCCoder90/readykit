/**
 * Production entry point (used by `npm start` and the Docker image).
 * Maps readykit's APP_URL onto adapter-node's ORIGIN so users only set one variable,
 * then starts the SvelteKit server from ./build.
 */
import http from 'node:http';

// readykit enforces body limits per route itself (src/lib/server/body-limit.ts); adapter-node's global
// default of 512 KB would otherwise reject attachment uploads and backup restores.
if (!process.env.BODY_SIZE_LIMIT) process.env.BODY_SIZE_LIMIT = 'Infinity';
if (process.env.APP_URL && !process.env.ORIGIN)
	process.env.ORIGIN = process.env.APP_URL.replace(/\/+$/, '');

if (!process.env.ORIGIN && !process.env.PROTOCOL_HEADER) {
	// Without ORIGIN, adapter-node builds each request's URL from the Host header and assumes
	// https unless a protocol header says otherwise. readykit itself only speaks plain HTTP, so a
	// zero-config `docker run -p 3000:3000` would see https://… URLs, and SvelteKit's CSRF check
	// would then refuse every form the browser posts from http://… (D-90). Use X-Forwarded-Proto
	// when a proxy sends it, plain http otherwise. A cross-site form cannot set this header, so the
	// CSRF check keeps working.
	process.env.PROTOCOL_HEADER = 'x-forwarded-proto';
	/** @typedef {(this: http.Server, event: string, ...args: unknown[]) => boolean} Emit */
	const emit = /** @type {Emit} */ (Reflect.get(http.Server.prototype, 'emit'));
	/** @type {Emit} */
	const emitWithProtocol = function (event, ...args) {
		if (event === 'request') {
			const req = /** @type {http.IncomingMessage} */ (args[0]);
			if (!req.headers['x-forwarded-proto']) req.headers['x-forwarded-proto'] = 'http';
		}
		return emit.call(this, event, ...args);
	};
	Reflect.set(http.Server.prototype, 'emit', emitWithProtocol);
}

// Non-literal specifier: the build output is generated and must not be pulled into typechecking.
const entry = './build/index.js';
await import(entry);
