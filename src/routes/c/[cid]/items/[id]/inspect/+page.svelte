<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import Checklist from '#lib/components/Checklist.svelte';
	import DueBadge from '#lib/components/DueBadge.svelte';
	import InspectionFields from '#lib/components/InspectionFields.svelte';
	import { intervalText } from '#lib/labels.ts';
	import { toText } from '#lib/text.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	// one check: preselected; none: only the general check
	// svelte-ignore state_referenced_locally
	let choice = $state(
		toText(form?.values?.point) || (data.points.length === 1 ? data.points[0].id : 'general')
	);
	const chosen = $derived(data.points.find((p) => p.id === choice));
</script>

<svelte:head><title>{m.inspect_item_title({ name: data.item.name })}</title></svelte:head>

<main class="page narrow">
	<p class="small muted">
		<a href="/c/{data.collection.id}/items/{data.item.id}">{data.item.name}</a>
	</p>
	<h1>{m.inspect_item_title({ name: data.item.name })}</h1>
	<FormError error={form?.error} issues={form?.issues} />
	<form method="post" class="stack">
		<fieldset data-testid="inspect-choice">
			<legend>{m.inspect_choose()}</legend>
			{#each data.points as p (p.id)}
				<label class="check">
					<input type="radio" name="point" value={p.id} bind:group={choice} />
					<span>
						{p.name}
						<span class="small muted">· {intervalText(p.interval_value, p.interval_unit)}</span>
					</span>
					<DueBadge
						nextDue={p.next_due}
						today={data.today}
						soonDays={data.collection.digest_days}
					/>
				</label>
			{/each}
			<label class="check">
				<input type="radio" name="point" value="general" bind:group={choice} />{m.inspect_general()}
			</label>
		</fieldset>
		{#if chosen?.checklist}
			<section class="card" aria-label={m.field_checklist()}>
				<Checklist source={chosen.checklist} interactive idPrefix="step" />
			</section>
		{/if}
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
