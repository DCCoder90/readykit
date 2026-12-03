<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate, fmtNumber } from '#lib/format.ts';
	import FormError from '#lib/components/FormError.svelte';
	import { reasonText, USAGE_REASON_LIST } from '#lib/labels.ts';
	import { toText } from '#lib/text.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const prev = (k: string) => toText(form?.values?.[k]);
	const prevReason = $derived(prev('reason') || data.reason);
</script>

<svelte:head><title>{m.use_title({ name: data.item.name })}</title></svelte:head>

<main class="page narrow">
	<p class="small muted">
		<a href="/c/{data.collection.id}/items/{data.item.id}">{data.item.name}</a>
	</p>
	<h1>{m.use_title({ name: data.item.name })}</h1>
	<FormError error={form?.error} issues={form?.issues} />
	<form method="post" class="stack">
		{#if data.item.tracking === 'batched'}
			<fieldset>
				<legend>{m.use_choose_batches()}</legend>
				<p class="small muted">{m.use_choose_batches_hint()}</p>
				{#if data.batches.length}
					<ul class="list" data-testid="use-batches">
						{#each data.batches as b (b.id)}
							<li class="row spread">
								<label for="b-{b.id}">
									<strong>{fmtNumber(b.quantity, 3)} {data.item.unit}</strong>
									<span class="small muted block">
										{b.effective_expiry
											? m.batch_expires({ date: fmtDate(b.effective_expiry) })
											: m.batch_no_expiry()}{#if b.vendor}
											· {b.vendor}{/if}
									</span>
								</label>
								<input type="hidden" name="batch_id" value={b.id} />
								<input
									id="b-{b.id}"
									name="batch_qty"
									inputmode="decimal"
									class="qty"
									aria-label={m.use_quantity_from_batch()}
								/>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="empty">{m.use_no_stock()}</p>
				{/if}
			</fieldset>
		{:else}
			<div class="field">
				<label for="quantity">
					{m.field_quantity()}
					<span class="hint">
						{m.use_in_stock({ count: fmtNumber(data.qty, 3), unit: data.item.unit })}
					</span>
				</label>
				<input id="quantity" name="quantity" inputmode="decimal" defaultValue={prev('quantity')} />
			</div>
		{/if}
		<div class="field">
			<label for="reason">{m.use_reason()}</label>
			<select id="reason" name="reason" required value={prevReason}>
				<option value="" disabled>{m.use_reason_choose()}</option>
				{#each USAGE_REASON_LIST as r (r)}<option value={r}>{reasonText(r)}</option>{/each}
			</select>
		</div>
		<div class="field">
			<label for="note">{m.field_notes()}</label>
			<input id="note" name="note" defaultValue={prev('note')} />
		</div>
		<label class="check">
			<input
				type="checkbox"
				name="add_to_shopping"
				value="1"
				checked={prevReason === 'rotation'}
			/>{m.use_add_replacement()}
		</label>
		<button class="primary" type="submit">{m.use_submit()}</button>
	</form>
</main>

<style>
	.qty {
		width: 6rem;
	}
	.block {
		display: block;
	}
</style>
