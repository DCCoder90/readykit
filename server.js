/**
 * Production entry point (used by `npm start` and the Docker image).
 * Maps readykit's APP_URL onto adapter-node's ORIGIN so users only set one variable,
 * then starts the SvelteKit server from ./build.
 */
// readykit enforces body limits per route itself (src/lib/server/body-limit.ts); adapter-node's global
// default of 512 KB would otherwise reject attachment uploads and backup restores.
if (!process.env.BODY_SIZE_LIMIT) process.env.BODY_SIZE_LIMIT = 'Infinity';
if (process.env.APP_URL && !process.env.ORIGIN)
	process.env.ORIGIN = process.env.APP_URL.replace(/\/+$/, '');
// Non-literal specifier: the build output is generated and must not be pulled into typechecking.
const entry = './build/index.js';
await import(entry);
