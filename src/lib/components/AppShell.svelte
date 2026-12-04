<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import TopBar from './TopBar.svelte';
	import BottomNav from './BottomNav.svelte';
	import Sidebar from './Sidebar.svelte';
	import CommandPalette from './CommandPalette.svelte';
	import { currentNavId, type NavContext } from '#lib/nav.ts';
	import type { Prefs } from '#lib/prefs.ts';
	import type { ShellView } from '#lib/views.ts';

	/**
	 * The app frame: sidebar + top bar on desktop (≥768px), top bar + bottom nav on phones.
	 * `data` is what `shellData()` (src/lib/server/shell.ts) returns.
	 */
	let {
		data,
		children
	}: {
		data: {
			user: { name: string; is_instance_admin: boolean; prefs: Prefs };
			collections: { id: string; name: string }[];
			collection: { id: string; name: string } | null;
			role: NavContext['role'];
			canWrite: boolean;
			views: ShellView[];
		};
		children: Snippet;
	} = $props();

	const ctx = $derived<NavContext>({
		collectionId: data.collection?.id ?? null,
		role: data.role,
		isAdmin: data.user.is_instance_admin
	});
	/** The saved view whose query is the items list's current (canonical) query, if any. */
	const currentView = $derived.by(() => {
		const query = (page.data as { viewQuery?: unknown }).viewQuery;
		if (typeof query !== 'string' || !data.collection) return null;
		if (page.url.pathname !== `/c/${data.collection.id}/items`) return null;
		return data.views.find((v) => v.query === query)?.id ?? null;
	});
	// a matching view is the current entry, not Items / Kits
	const current = $derived(currentView ? null : currentNavId(ctx, page.url));
</script>

<div class="shell" class:with-tabs={!!data.collection}>
	<Sidebar
		{ctx}
		nav={data.user.prefs.nav}
		{current}
		views={data.views}
		{currentView}
		userName={data.user.name}
	/>
	<div class="shell-body">
		<TopBar
			collectionId={data.collection?.id ?? null}
			collections={data.collections}
			canWrite={data.canWrite}
			theme={data.user.prefs.theme}
		/>
		{@render children()}
	</div>
	{#if data.collection}<BottomNav collectionId={data.collection.id} />{/if}
</div>
<CommandPalette {ctx} canWrite={data.canWrite} views={data.views} />

<style>
	.shell-body {
		min-width: 0;
	}
	@media (min-width: 768px) {
		.shell {
			display: grid;
			grid-template-columns: 15.5rem minmax(0, 1fr);
			align-items: start;
		}
		.shell :global(.page) {
			padding: 1.5rem 1.5rem 3rem;
		}
	}
	@media (min-width: 1280px) {
		.shell {
			grid-template-columns: 16.5rem minmax(0, 1fr);
		}
		.shell :global(.page) {
			padding-inline: 2.5rem;
		}
	}
	@media (max-width: 767.98px) {
		.shell:not(.with-tabs) :global(.page) {
			padding-bottom: 2rem;
		}
	}
</style>
