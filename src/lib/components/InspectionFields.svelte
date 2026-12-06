<script lang="ts">
	/** Result, date, recount and notes: shared by the point and item inspect forms. */
	import { m } from '#lib/paraglide/messages.js';
	import { fmtNumber } from '#lib/format.ts';
	import { toText } from '#lib/text.ts';

	let {
		values,
		today,
		qty,
		unit,
		tracking
	}: {
		values: Record<string, unknown> | undefined;
		today: string;
		qty: number;
		unit: string;
		tracking: string;
	} = $props();
	const prev = (k: string) => toText(values?.[k]);
</script>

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
		max={today}
		defaultValue={prev('performed_on') || today}
	/>
</div>
<div class="field">
	<label for="quantity_counted">
		{m.inspection_recount()}
		<span class="hint">
			{m.inspection_recount_hint({ count: fmtNumber(qty, 3), unit: unit })}
		</span>
	</label>
	<input
		id="quantity_counted"
		name="quantity_counted"
		inputmode="decimal"
		defaultValue={prev('quantity_counted')}
	/>
	{#if tracking === 'batched'}<p class="small muted">
			{m.inspection_recount_batched()}
		</p>{/if}
</div>
<div class="field">
	<label for="notes">{m.field_notes()}</label>
	<textarea id="notes" name="notes">{prev('notes')}</textarea>
</div>
