<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { fmtNumber } from '#lib/format.ts';
	import FormError from '#lib/components/FormError.svelte';
	import Attachments from '#lib/components/Attachments.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
	const photo = $derived(data.photos[data.location.id]);
</script>

<svelte:head><title>{data.location.name} · {data.collection.name}</title></svelte:head>

<main class="page">
	<nav class="breadcrumb" aria-label={m.breadcrumb()}>
		<a href="{base}/locations">{m.nav_locations()}</a>
		{#each data.path.slice(0, -1) as p (p.id)}
			<!-- i18n-ignore -->
			› <a href="{base}/locations/{p.id}">{p.name}</a>
		{/each}
	</nav>
	<div class="row spread">
		<h1>{data.location.name}</h1>
		{#if data.canWrite}
			<div class="row">
				<a class="btn" href="{base}/locations/{data.location.id}/edit">{m.action_edit()}</a>
			</div>
		{/if}
	</div>
	{#if photo}<img class="hero" src="{base}/files/{photo}" alt={data.location.name} />{/if}
	{#if data.location.description}<p>{data.location.description}</p>{/if}
	<p class="small muted">
		{m.location_label({ slug: data.location.label_slug })} ·
		<a href="{base}/labels.pdf?location={data.location.id}" target="_blank">
			{m.location_print_label()}
		</a>
	</p>
	<FormError error={form?.error} />

	{#if data.totals.length}
		<section aria-labelledby="h-totals">
			<h2 id="h-totals">{m.location_totals()}</h2>
			<p class="small muted">{m.location_totals_hint()}</p>
			<ul class="chips" data-testid="location-totals">
				{#each data.totals as t (t.unit)}<li class="badge">
						{fmtNumber(t.amount)}
						{t.unit}
					</li>{/each}
			</ul>
		</section>
	{/if}

	<h2>{m.location_sublocations()}</h2>
	{#if data.children.length}
		<ul class="list">
			{#each data.children as c (c.id)}
				<li><a class="rowlink" href="{base}/locations/{c.id}">{c.name}</a></li>
			{/each}
		</ul>
	{:else}
		<p class="empty">{m.location_no_sublocations()}</p>
	{/if}
	{#if data.canWrite}
		<p><a href="{base}/locations/new?parent={data.location.id}">{m.location_add_sub()}</a></p>
	{/if}

	<h2>{m.location_contents()}</h2>
	{#if data.items.length}
		<ul class="list">
			{#each data.items as i (i.id)}
				<li>
					<a class="rowlink" href="{base}/items/{i.id}">
						<span>
							{i.name}{#if i.is_kit}
								<span class="badge">{m.item_kit_badge()}</span>{/if}
						</span>
						<span class="num">{fmtNumber(i.qty)} {i.unit}</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">{m.location_empty()}</p>
	{/if}
	{#if data.canWrite}
		<p>
			<a class="btn" href="{base}/items/new?location={data.location.id}">{m.item_add_here()}</a>
		</p>
	{/if}

	<Attachments
		collectionId={data.collection.id}
		ownerType="location"
		ownerId={data.location.id}
		attachments={data.attachments}
		canWrite={data.canWrite}
	/>

	{#if data.canWrite}
		<form method="post" action="?/delete" use:enhance class="actions">
			<button class="danger" type="submit">{m.location_delete()}</button>
		</form>
	{/if}
</main>

<style>
	.hero {
		width: 100%;
		max-height: 14rem;
		object-fit: cover;
		border-radius: var(--radius);
	}
</style>
