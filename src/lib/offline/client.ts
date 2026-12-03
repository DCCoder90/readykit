/**
 * Browser side of the offline mode: keeps the read-only snapshot in IndexedDB and the
 * "available offline" attachments in Cache Storage. Every function swallows storage errors
 * (private mode, quota) so the online app keeps working.
 */
import { openDB, type IDBPDatabase } from 'idb';
import type { Snapshot } from '../snapshot.ts';
import { FILES_CACHE, OFFLINE_DB } from './constants.ts';

const STORE = 'snapshot';
const KEY = 'current';

function db(): Promise<IDBPDatabase> {
	return openDB(OFFLINE_DB, 1, {
		upgrade(d) {
			d.createObjectStore(STORE);
		}
	});
}

export async function loadSnapshot(): Promise<Snapshot | null> {
	try {
		return ((await (await db()).get(STORE, KEY)) as Snapshot | undefined) ?? null;
	} catch {
		return null;
	}
}

/** Removes the snapshot and the offline files (sign-out, or a different user signed in). */
export async function clearOffline(): Promise<void> {
	try {
		await (await db()).delete(STORE, KEY);
	} catch {
		// nothing stored
	}
	if ('caches' in globalThis) await caches.delete(FILES_CACHE).catch(() => false);
}

async function syncFiles(s: Snapshot): Promise<void> {
	if (!('caches' in globalThis)) return;
	const cache = await caches.open(FILES_CACHE);
	const wanted = new Set(
		s.collections.flatMap((c) => c.attachments.map((a) => new URL(a.url, location.origin).href))
	);
	for (const req of await cache.keys()) if (!wanted.has(req.url)) await cache.delete(req);
	for (const url of wanted) {
		if (await cache.match(url)) continue;
		// one failed download must not stop the others; the next refresh retries it
		try {
			const r = await fetch(url, { credentials: 'same-origin' });
			// a redirect means the session ended (login page); never cache that as the file
			if (r.ok && !r.redirected) await cache.put(url, r);
		} catch {
			// offline again or the server went away
		}
	}
}

export type RefreshResult = 'ok' | 'signed-out' | 'failed';

/** Fetches a fresh snapshot (on every load, navigation and reconnect). */
export async function refreshSnapshot(): Promise<RefreshResult> {
	try {
		const r = await fetch('/api/snapshot', { credentials: 'same-origin', cache: 'no-store' });
		if (r.status === 401) {
			await clearOffline();
			return 'signed-out';
		}
		if (!r.ok) return 'failed';
		const s = (await r.json()) as Snapshot;
		const prev = await loadSnapshot();
		if (prev && prev.user.id !== s.user.id) await clearOffline();
		await (await db()).put(STORE, s, KEY);
		await syncFiles(s);
		// ask the browser not to evict offline data under storage pressure (best effort)
		void navigator.storage?.persist?.().catch(() => false);
		return 'ok';
	} catch {
		return 'failed';
	}
}

export interface OfflineStatus {
	generated_at: string | null;
	files: number;
	file_bytes: number;
	usage: number | null;
	quota: number | null;
}

export async function offlineStatus(): Promise<OfflineStatus> {
	const s = await loadSnapshot();
	let files = 0;
	let bytes = 0;
	if (s && 'caches' in globalThis) {
		const cache = await caches.open(FILES_CACHE);
		for (const a of s.collections.flatMap((c) => c.attachments)) {
			if (await cache.match(new URL(a.url, location.origin).href)) {
				files++;
				bytes += a.size;
			}
		}
	}
	const est = await navigator.storage?.estimate?.().catch(() => undefined);
	return {
		generated_at: s?.generated_at ?? null,
		files,
		file_bytes: bytes,
		usage: est?.usage ?? null,
		quota: est?.quota ?? null
	};
}
