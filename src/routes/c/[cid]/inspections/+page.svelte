<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import DueBadge from '#lib/components/DueBadge.svelte';
	import { fmtDate } from '#lib/format.ts';
	import { resultText } from '#lib/labels.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
</script>

<svelte:head><title>{m.nav_inspections()} · {data.collection.name}</title></svelte:head>

<main class="page">
	<h1>{m.nav_inspections()}</h1>
	<nav class="segmented" aria-label={m.inspections_tabs()}>
		<a
			class="seg"
			href="{base}/inspections"
			aria-current={data.tab === 'scheduled' ? 'page' : undefined}
			data-sveltekit-noscroll
		>
			{m.inspections_tab_scheduled()}
		</a>
		<a
			class="seg"
			href="{base}/inspections?tab=past"
			aria-current={data.tab === 'past' ? 'page' : undefined}
			data-sveltekit-noscroll
		>
			{m.inspections_tab_past()}
		</a>
	</nav>
	{#if data.tab === 'past'}
		<section aria-labelledby="h-past" data-testid="past-inspections">
			<h2 id="h-past" class="visually-hidden">{m.inspections_past()}</h2>
			{#if data.past.length}
				<ul class="list">
					{#each data.past as x (x.id)}
						<li>
							<a class="rowlink" href="{base}/inspections/{x.id}">
								<span class="stack-tight">
									<span>{x.item_name} · {x.point_name}</span>
									<span class="small muted">
										{fmtDate(x.performed_on)}{#if x.performed_by_name}
											· {m.history_by({ name: x.performed_by_name })}{/if}
									</span>
								</span>
								<span
									class="badge {x.result === 'ok'
										? 'ok'
										: x.result === 'failed'
											? 'overdue'
											: 'due'}"
								>
									{resultText(x.result)}
								</span>
							</a>
						</li>
					{/each}
				</ul>
				{#if data.next}<p>
						<a href="?tab=past&before={encodeURIComponent(data.next)}">{m.inspections_older()}</a>
					</p>{/if}
			{:else}
				<p class="empty">{m.inspections_past_empty()}</p>
			{/if}
		</section>
	{:else}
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
	{/if}
</main>

<style>
	.stack-tight {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}
</style>
