<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate, fmtNumber } from '#lib/format.ts';
	import Attachments from '#lib/components/Attachments.svelte';
	import { resultText } from '#lib/labels.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
	const x = $derived(data.inspection);
	const badge = $derived(x.result === 'ok' ? 'ok' : x.result === 'failed' ? 'overdue' : 'due');
	const title = $derived(
		data.saved ? m.inspection_saved_title() : `${m.inspection_view_title()} · ${data.point.name}`
	);
</script>

<svelte:head><title>{title} · {data.item.name}</title></svelte:head>

<main class="page narrow">
	<h1>{title}</h1>
	{#if data.saved}
		<div class="card stack" role="status">
			<p>
				<strong>{data.item.name}</strong> · {data.point.name} · {resultText(x.result)} · {fmtDate(
					x.performed_on
				)}
			</p>
			<p data-testid="next-due">
				{#if data.point.next_due}{m.inspection_next_due({
						date: fmtDate(data.point.next_due)
					})}{:else}{m.due_nothing()}{/if}
			</p>
		</div>
	{:else}
		{#if data.item.deleted}<p class="warn" role="note">{m.inspection_item_removed()}</p>{/if}
		<dl class="card details" data-testid="inspection">
			<dt>{m.inspection_item()}</dt>
			<dd>
				{#if data.item.deleted}{data.item.name}{:else}<a href="{base}/items/{data.item.id}">
						{data.item.name}
					</a>{/if}
			</dd>
			<dt>{m.inspection_point()}</dt>
			<dd>
				{#if data.point.deleted}{data.point.name}{:else}<a
						href="{base}/items/{data.item.id}/points/{data.point.id}"
					>
						{data.point.name}
					</a>{/if}
			</dd>
			<dt>{m.inspection_date()}</dt>
			<dd>{fmtDate(x.performed_on)}</dd>
			<dt>{m.inspection_result()}</dt>
			<dd><span class="badge {badge}" data-testid="result">{resultText(x.result)}</span></dd>
			{#if x.performed_by_name}
				<dt>{m.inspection_performed_by()}</dt>
				<dd>{x.performed_by_name}</dd>
			{/if}
			{#if x.quantity_counted !== null}
				<dt>{m.inspection_recount()}</dt>
				<dd data-testid="recount">
					{m.inspection_counted({
						count: fmtNumber(x.quantity_counted, 3),
						unit: data.item.unit
					})}
				</dd>
			{/if}
			{#if !data.point.deleted}
				<dt>{m.inspection_next_due_label()}</dt>
				<dd data-testid="next-due">
					{data.point.next_due ? fmtDate(data.point.next_due) : m.due_nothing()}
				</dd>
			{/if}
		</dl>
		{#if x.notes}
			<section aria-labelledby="h-notes">
				<h2 id="h-notes">{m.inspection_notes()}</h2>
				<p class="notes card" data-testid="notes">{x.notes}</p>
			</section>
		{/if}
	{/if}
	{#if data.saved || data.attachments.length || (data.canWrite && !data.item.deleted)}
		<Attachments
			collectionId={data.collection.id}
			ownerType="inspection"
			ownerId={x.id}
			attachments={data.attachments}
			canWrite={data.canWrite && !data.item.deleted}
		/>
	{/if}
	{#if data.saved}
		<div class="actions">
			<a class="btn primary" href="{base}/items/{data.item.id}">{m.inspection_done()}</a>
			<a class="btn" href={base}>{m.nav_home()}</a>
		</div>
	{/if}
</main>

<style>
	.details {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.4rem 1rem;
		margin: 0 0 1rem;
	}
	.details dt {
		color: var(--muted);
	}
	.details dd {
		margin: 0;
	}
	.notes {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
