<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import { m } from '#lib/paraglide/messages.js';
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { applyHtmlAttrs, DEFAULT_PREFS, htmlAttrs, mirrorPrefs } from '#lib/prefs.ts';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
	let online = $state(true);
	const onOfflinePage = $derived(page.url.pathname.startsWith('/offline'));

	// The server renders the <html> theme attributes; after a change without a full load (e.g. the
	// appearance form) they are re-applied here. The prefs are mirrored for the static offline page.
	$effect(() => {
		if (onOfflinePage) return;
		const prefs = data.user?.prefs ?? null;
		applyHtmlAttrs(document.documentElement, htmlAttrs(prefs ?? DEFAULT_PREFS));
		mirrorPrefs(prefs);
	});

	// Edit controls are disabled while the browser is offline (PLAN › Offline: no queued edits).
	const EDIT_CONTROLS =
		'form[method="post" i] :is(button, input, select, textarea), input[type="file"]';
	function setEditsDisabled(off: boolean) {
		if (off) {
			for (const el of document.querySelectorAll<HTMLInputElement>(EDIT_CONTROLS)) {
				if (el.disabled) continue;
				el.disabled = true;
				el.dataset.offlineDisabled = '1';
			}
		} else {
			for (const el of document.querySelectorAll<HTMLInputElement>('[data-offline-disabled]')) {
				el.disabled = false;
				delete el.dataset.offlineDisabled;
			}
		}
	}

	// Snapshot refresh: one at a time; a request during a refresh runs once more afterwards.
	let running = false;
	let again = false;
	let lastSync = 0;
	async function sync() {
		if (onOfflinePage) return;
		if (running) {
			again = true;
			return;
		}
		running = true;
		try {
			const offline = await import('#lib/offline/client.ts');
			do {
				again = false;
				lastSync = Date.now();
				let result: string = 'signed-out';
				if (data.user) result = await offline.refreshSnapshot();
				else await offline.clearOffline();
				document.documentElement.dataset.snapshot = result;
			} while (again);
		} catch {
			// e.g. the chunk is gone after a redeploy; the next load tries again
			document.documentElement.dataset.snapshot = 'failed';
		} finally {
			running = false;
		}
	}

	// Refresh after a full load, after a form submission, on reconnect (below), and otherwise at most
	// once a minute while browsing — the snapshot is rebuilt from scratch on the server.
	const BROWSE_INTERVAL_MS = 60_000;
	afterNavigate((nav) => {
		setEditsDisabled(!online);
		const sinceLast = Date.now() - lastSync;
		if (nav.type === 'enter' || nav.type === 'form' || !data.user || sinceLast > BROWSE_INTERVAL_MS)
			void sync();
	});

	onMount(() => {
		// Marks the page as interactive (hydrated); end-to-end tests wait for it.
		document.documentElement.dataset.ready = '1';
		online = navigator.onLine;
		setEditsDisabled(!online);
		const goOnline = () => {
			online = true;
			setEditsDisabled(false);
			void sync();
		};
		const goOffline = () => {
			online = false;
			setEditsDisabled(true);
		};
		// a submit that slips through (e.g. Enter in a field) is stopped too
		const blockSubmit = (e: SubmitEvent) => {
			if (!navigator.onLine) {
				e.preventDefault();
				e.stopImmediatePropagation();
			}
		};
		addEventListener('online', goOnline);
		addEventListener('offline', goOffline);
		document.addEventListener('submit', blockSubmit, true);
		return () => {
			removeEventListener('online', goOnline);
			removeEventListener('offline', goOffline);
			document.removeEventListener('submit', blockSubmit, true);
		};
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{m.app_name()}</title>
</svelte:head>

{#if !online && !onOfflinePage}
	<div class="offline-banner" role="status" data-testid="offline-banner">
		{m.offline_banner()}
		<a href="/offline#{page.url.pathname}{page.url.search}" data-sveltekit-reload>
			{m.offline_open_view()}
		</a>
	</div>
{/if}

{@render children()}
