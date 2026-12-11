<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate, fmtNumber } from '#lib/format.ts';
	import FormError from '#lib/components/FormError.svelte';
	import Checklist from '#lib/components/Checklist.svelte';
	import DueBadge from '#lib/components/DueBadge.svelte';
	import PointFields from '#lib/components/PointFields.svelte';
	import { intervalText, resultText } from '#lib/labels.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
	const p = $derived(data.point);
</script>

<svelte:head><title>{p.name} · {data.item.name}</title></svelte:head>

<main class="page">
	<nav class="breadcrumb" aria-label={m.breadcrumb()}>
		<a href="{base}/items/{data.item.id}">{data.item.name}</a>
	</nav>
	<h1>{p.name}</h1>
	<div class="row">
		<DueBadge nextDue={p.next_due} today={data.today} soonDays={data.collection.digest_days} />
		<span class="small muted">{intervalText(p.interval_value, p.interval_unit)}</span>
		{#if p.cap_at_expiry}<span class="badge">{m.point_capped()}</span>{/if}
	</div>
	{#if p.last_done_on}<p class="small muted">
			{m.point_last_done({ date: fmtDate(p.last_done_on) })}
		</p>{/if}
	<Checklist source={p.checklist} />
	{#if data.canWrite}
		<p>
			<a class="btn primary" href="{base}/items/{data.item.id}/points/{p.id}/inspect">
				{m.inspect_action()}
			</a>
		</p>
	{/if}
	<FormError error={form?.error} issues={form?.issues} />
	{#if form && 'saved' in form}<p class="ok" role="status">{m.saved()}</p>{/if}

	<h2>{m.inspections_title()}</h2>
	{#if data.inspections.length}
		<ol class="list" data-testid="inspections">
			{#each data.inspections as x (x.id)}
				<li>
					<a class="row spread open" href="{base}/inspections/{x.id}" data-testid="open-inspection">
						<strong>
							<span
								class="badge {x.result === 'ok' ? 'ok' : x.result === 'failed' ? 'overdue' : 'due'}"
							>
								{resultText(x.result)}
							</span>
						</strong>
						<span class="small">{fmtDate(x.performed_on)}</span>
					</a>
					{#if x.performed_by_name}<div class="small muted">
							{m.history_by({ name: x.performed_by_name })}
						</div>{/if}
					{#if x.quantity_counted !== null}<div class="small">
							{m.inspection_counted({
								count: fmtNumber(x.quantity_counted, 3),
								unit: data.item.unit
							})}
						</div>{/if}
					{#if x.notes}<p class="small notes">{x.notes}</p>{/if}
					<div class="row">
						{#each data.photos.filter((ph) => ph.owner_id === x.id) as ph (ph.id)}
							<a href="{base}/files/{ph.id}" target="_blank" rel="noopener">
								<img
									class="thumb"
									src="{base}/files/{ph.id}{ph.thumb_key ? '?v=thumb' : ''}"
									alt={ph.caption ?? ph.filename}
									width="56"
									height="56"
								/>
							</a>
						{/each}
					</div>
				</li>
			{/each}
		</ol>
	{:else}
		<p class="empty">{m.inspections_empty()}</p>
	{/if}

	{#if data.canWrite}
		<details class="card">
			<summary>{m.point_edit()}</summary>
			<form method="post" action="?/update" use:enhance class="stack">
				<PointFields values={p} idPrefix="edit-point" />
				<button class="primary" type="submit">{m.action_save()}</button>
			</form>
		</details>
		<form method="post" action="?/delete" use:enhance class="actions">
			<button class="danger" type="submit">{m.point_delete()}</button>
		</form>
	{/if}
</main>

<style>
	a.open {
		color: inherit;
		text-decoration: none;
		min-height: 32px;
	}
	a.open:hover .small,
	a.open:focus-visible .small {
		text-decoration: underline;
	}
	.thumb {
		width: 56px;
		height: 56px;
		object-fit: cover;
		border-radius: 6px;
	}
	.notes {
		white-space: pre-wrap;
	}
</style>
