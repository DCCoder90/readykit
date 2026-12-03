<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate } from '#lib/format.ts';
	import Attachments from '#lib/components/Attachments.svelte';
	import { resultText } from '#lib/labels.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
</script>

<svelte:head><title>{m.inspection_saved_title()} · {data.point.name}</title></svelte:head>

<main class="page narrow">
	<h1>{m.inspection_saved_title()}</h1>
	<div class="card stack" role="status">
		<p>
			<strong>{data.item.name}</strong> · {data.point.name} · {resultText(data.inspection.result)} · {fmtDate(
				data.inspection.performed_on
			)}
		</p>
		<p data-testid="next-due">
			{#if data.point.next_due}{m.inspection_next_due({
					date: fmtDate(data.point.next_due)
				})}{:else}{m.due_nothing()}{/if}
		</p>
	</div>
	<Attachments
		collectionId={data.collection.id}
		ownerType="inspection"
		ownerId={data.inspection.id}
		attachments={data.attachments}
		canWrite={data.canWrite}
	/>
	<div class="actions">
		<a class="btn primary" href="{base}/items/{data.item.id}">{m.inspection_done()}</a>
		<a class="btn" href={base}>{m.nav_home()}</a>
	</div>
</main>
