<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
</script>

<svelte:head><title>{m.nav_locations()} · {data.collection.name}</title></svelte:head>

<main class="page">
	<div class="row spread">
		<h1>{m.nav_locations()}</h1>
		{#if data.canWrite}<a class="btn primary" href="{base}/locations/new">
				{m.location_add()}
			</a>{/if}
	</div>
	{#if data.tree.length}
		<ul class="list">
			{#each data.tree as l (l.id)}
				<li style="padding-left: {0.9 + l.depth * 1.1}rem">
					<a class="rowlink" href="{base}/locations/{l.id}">
						<span>{l.name}</span>
						<span class="badge">
							{l.kind === 'area'
								? m.location_kind_area()
								: l.kind === 'room'
									? m.location_kind_room()
									: m.location_kind_container()}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">{m.locations_empty()}</p>
	{/if}
</main>
