/**
 * readykit service worker (PLAN › Offline):
 *  - caches the app shell (built assets, static files, the prerendered /offline page)
 *  - when a page cannot be loaded (no network, or the server/proxy is down), redirects to
 *    /offline#<path>, which renders the read-only snapshot from IndexedDB
 *  - serves attachments marked "available offline" from the files cache the page fills
 * It never caches authenticated pages or data itself.
 */
import { self as sw } from '$app/service-worker';
import { assets, immutable, prerendered } from '$app/manifest';
import { FILES_CACHE } from '#lib/offline/constants.ts';

const SHELL_ASSETS = new Set(
	[...immutable, ...assets, ...prerendered].map((f) => `/${f.path.replace(/^\//, '')}`)
);
// `$app/env`'s version is not available inside a worker; the asset list changes with every build.
const SHELL = `shell-${hash([...SHELL_ASSETS].sort().join('|'))}`;

function hash(s: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
	return (h >>> 0).toString(36);
}
const FILE_PATH = /^\/c\/[^/]+\/files\/[^/]+$/;

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(SHELL)
			.then((c) => c.addAll([...SHELL_ASSETS]))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(
					keys.filter((k) => k.startsWith('shell-') && k !== SHELL).map((k) => caches.delete(k))
				)
			)
			.then(() => sw.clients.claim())
	);
});

const serverDown = (r: Response) => r.status === 502 || r.status === 503 || r.status === 504;

async function shellAsset(request: Request): Promise<Response> {
	const cached = await caches.match(request, { cacheName: SHELL });
	return cached ?? fetch(request);
}

async function offlineFile(request: Request): Promise<Response> {
	try {
		const r = await fetch(request);
		if (!serverDown(r)) return r;
	} catch {
		// fall through to the cache
	}
	const cached = await caches.match(request, { cacheName: FILES_CACHE, ignoreSearch: true });
	return (
		cached ?? new Response('offline', { status: 503, headers: { 'content-type': 'text/plain' } })
	);
}

async function page(request: Request, url: URL): Promise<Response> {
	try {
		const r = await fetch(request);
		if (!serverDown(r)) return r;
	} catch {
		// fall through to the offline view
	}
	return Response.redirect(`/offline#${url.pathname}${url.search}`, 302);
}

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== sw.location.origin) return;
	if (SHELL_ASSETS.has(url.pathname)) {
		event.respondWith(shellAsset(request));
	} else if (FILE_PATH.test(url.pathname)) {
		event.respondWith(offlineFile(request));
	} else if (request.mode === 'navigate') {
		event.respondWith(page(request, url));
	}
});
