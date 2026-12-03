<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtNumber } from '#lib/format.ts';
	import FormError from '#lib/components/FormError.svelte';
	import Checklist from '#lib/components/Checklist.svelte';
	import { toText } from '#lib/text.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const prev = (k: string) => toText(form?.values?.[k]);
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
		<fieldset>
			<legend>{m.inspection_result()}</legend>
			<label class="check">
				<input
					type="radio"
					name="result"
					value="ok"
					required
					checked={prev('result') === 'ok'}
				/>{m.result_ok()}
			</label>
			<label class="check">
				<input
					type="radio"
					name="result"
					value="attention"
					checked={prev('result') === 'attention'}
				/>{m.result_attention()}
			</label>
			<label class="check">
				<input
					type="radio"
					name="result"
					value="failed"
					checked={prev('result') === 'failed'}
				/>{m.result_failed()}
			</label>
		</fieldset>
		<div class="field">
			<label for="performed_on">{m.inspection_date()}</label>
			<input
				id="performed_on"
				name="performed_on"
				type="date"
				max={data.today}
				defaultValue={prev('performed_on') || data.today}
			/>
		</div>
		<div class="field">
			<label for="quantity_counted">
				{m.inspection_recount()}
				<span class="hint">
					{m.inspection_recount_hint({ count: fmtNumber(data.qty, 3), unit: data.item.unit })}
				</span>
			</label>
			<input
				id="quantity_counted"
				name="quantity_counted"
				inputmode="decimal"
				defaultValue={prev('quantity_counted')}
			/>
			{#if data.item.tracking === 'batched'}<p class="small muted">
					{m.inspection_recount_batched()}
				</p>{/if}
		</div>
		<div class="field">
			<label for="notes">{m.field_notes()}</label>
			<textarea id="notes" name="notes">{prev('notes')}</textarea>
		</div>
		<button class="primary" type="submit">{m.inspection_save()}</button>
	</form>
</main>
