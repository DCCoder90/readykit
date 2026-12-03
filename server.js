/**
 * Production entry point (used by `npm start` and the Docker image).
 * Maps readykit's APP_URL onto adapter-node's ORIGIN so users only set one variable,
 * then starts the SvelteKit server from ./build.
 */
if (process.env.APP_URL && !process.env.ORIGIN)
	process.env.ORIGIN = process.env.APP_URL.replace(/\/+$/, '');
// Non-literal specifier: the build output is generated and must not be pulled into typechecking.
const entry = './build/index.js';
await import(entry);
