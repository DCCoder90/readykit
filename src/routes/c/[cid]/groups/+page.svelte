<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import GroupTile from '#lib/components/GroupTile.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
</script>

<svelte:head><title>{m.groups_title()} · {data.collection.name}</title></svelte:head>

<main class="page">
	<div class="row spread">
		<h1>{m.groups_title()}</h1>
		{#if data.canWrite}<a class="btn primary" href="{base}/groups/new">{m.group_add()}</a>{/if}
	</div>
	<p class="small muted">{m.groups_body()}</p>
	{#if data.groups.length}
		<div class="tiles">
			{#each data.groups as t (t.group.id)}
				<GroupTile
					href="{base}/groups/{t.group.id}"
					name={t.group.name}
					total={t.total}
					target={t.target}
					progress={t.progress}
					days={t.days_of_supply}
				/>
			{/each}
		</div>
	{:else}
		<p class="empty">{m.groups_empty()}</p>
	{/if}
</main>
