<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
</script>

<svelte:head><title>{data.collection.name} · {m.app_name()}</title></svelte:head>

<main class="page">
	<h1>{data.collection.name}</h1>
	<form method="get" action="{base}/items" role="search" class="row">
		<label for="dash-q" class="visually-hidden">{m.search_label()}</label>
		<input id="dash-q" name="q" type="search" placeholder={m.search_placeholder()} style="flex:1" />
		<button type="submit">{m.search_submit()}</button>
	</form>
	{#if data.canWrite}
		<div class="actions">
			<a class="btn primary" href="{base}/items/new">{m.item_add()}</a>
			<a class="btn" href="{base}/locations/new">{m.location_add()}</a>
		</div>
	{/if}

	<section>
		<h2>{m.dash_restock()}</h2>
		{#if data.restock.length}
			<ul class="list">
				{#each data.restock as i (i.id)}<li>
						<a class="rowlink" href="{base}/items/{i.id}">{i.name}</a>
					</li>{/each}
			</ul>
		{:else}<p class="empty">{m.dash_nothing()}</p>{/if}
	</section>

	<section>
		<h2>{m.dash_recent()}</h2>
		{#if data.recent.length}
			<ul class="list">
				{#each data.recent as i (i.id)}<li>
						<a class="rowlink" href="{base}/items/{i.id}">{i.name}</a>
					</li>{/each}
			</ul>
		{:else}<p class="empty">{m.dash_empty_collection()}</p>{/if}
	</section>
</main>
