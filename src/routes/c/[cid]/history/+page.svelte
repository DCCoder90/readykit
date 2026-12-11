<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import HistoryList from '#lib/components/HistoryList.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{m.history_title()} · {data.collection.name}</title></svelte:head>

<main class="page">
	<h1>{m.history_title()}</h1>
	<HistoryList
		entries={data.entries}
		timezone={data.collection.timezone}
		showEntity
		base="/c/{data.collection.id}"
	/>
	{#if data.next}<p>
			<a href="?before={encodeURIComponent(data.next)}">{m.history_older()}</a>
		</p>{/if}
</main>
