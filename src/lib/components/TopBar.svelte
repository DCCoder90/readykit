<script lang="ts">
	import { goto } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';

	let {
		collectionId,
		collections
	}: { collectionId: string; collections: { id: string; name: string }[] } = $props();
</script>

<header class="topbar">
	<a class="brand" href="/c/{collectionId}">{m.app_name()}</a>
	<label class="visually-hidden" for="collection-switcher">{m.collection_switch()}</label>
	<select
		id="collection-switcher"
		class="switcher"
		value={collectionId}
		onchange={(e) => goto(`/c/${e.currentTarget.value}`)}
	>
		{#each collections as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
	</select>
	<span class="spacer"></span>
	<a class="btn" href="/c/{collectionId}/scan">{m.nav_scan()}</a>
	<a class="btn" href="/c/{collectionId}/items" aria-label={m.nav_search()}>{m.nav_search()}</a>
</header>

<style>
	.switcher {
		width: auto;
		max-width: 50vw;
		min-height: 40px;
		padding: 0.3rem 0.5rem;
	}
</style>
