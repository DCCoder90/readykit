<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import DueBadge from '#lib/components/DueBadge.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
</script>

<svelte:head><title>{m.nav_inspections()} · {data.collection.name}</title></svelte:head>

<main class="page">
	<h1>{m.nav_inspections()}</h1>
	<p class="muted">{m.inspections_intro()}</p>
	<section aria-labelledby="h-scheduled" data-testid="inspection-points">
		<h2 id="h-scheduled">{m.inspections_scheduled()}</h2>
		{#if data.points.length}
			<ul class="list">
				{#each data.points as r (r.point_id)}
					<li>
						<a class="rowlink" href="{base}/items/{r.item_id}/points/{r.point_id}">
							<span>{r.item_name} · {r.point_name}</span>
							<DueBadge
								nextDue={r.next_due}
								today={data.today}
								soonDays={data.collection.digest_days}
							/>
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">{m.inspections_none_scheduled()}</p>
		{/if}
	</section>
	{#if data.needsFirstTest.length}
		<section aria-labelledby="h-first">
			<h2 id="h-first">{m.inspections_first_test()}</h2>
			<ul class="list">
				{#each data.needsFirstTest as i (i.id)}
					<li><a class="rowlink" href="{base}/items/{i.id}">{i.name}</a></li>
				{/each}
			</ul>
		</section>
	{/if}
</main>
