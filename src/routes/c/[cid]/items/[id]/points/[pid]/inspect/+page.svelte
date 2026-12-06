<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import Checklist from '#lib/components/Checklist.svelte';
	import InspectionFields from '#lib/components/InspectionFields.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{m.inspect_title({ name: data.point.name })}</title></svelte:head>

<main class="page narrow">
	<p class="small muted">
		<a href="/c/{data.collection.id}/items/{data.item.id}">{data.item.name}</a>
	</p>
	<h1>{m.inspect_title({ name: data.point.name })}</h1>
	{#if data.point.checklist}
		<section class="card" aria-label={m.field_checklist()}>
			<Checklist source={data.point.checklist} interactive idPrefix="step" />
		</section>
	{/if}
	<FormError error={form?.error} issues={form?.issues} />
	<form method="post" class="stack">
		<InspectionFields
			values={form?.values}
			today={data.today}
			qty={data.qty}
			unit={data.item.unit}
			tracking={data.item.tracking}
		/>
		<button class="primary" type="submit">{m.inspection_save()}</button>
	</form>
</main>
