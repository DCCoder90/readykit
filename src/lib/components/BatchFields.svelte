<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { toText } from '#lib/text.ts';

	let { values = {}, idPrefix }: { values?: object; idPrefix: string } = $props();
	const str = (k: string) => toText((values as Record<string, unknown>)[k]);
</script>

<div class="grid2">
	<div class="field">
		<label for="{idPrefix}-quantity">{m.field_quantity()}</label>
		<input
			id="{idPrefix}-quantity"
			name="quantity"
			inputmode="decimal"
			required
			value={str('quantity')}
		/>
	</div>
	<div class="field">
		<label for="{idPrefix}-printed">{m.field_printed_expiry()}</label>
		<input
			id="{idPrefix}-printed"
			name="printed_expiry"
			type="date"
			value={str('printed_expiry')}
		/>
	</div>
</div>
<div class="grid2">
	<div class="field">
		<label for="{idPrefix}-estimated">{m.field_estimated_expiry()}</label>
		<input
			id="{idPrefix}-estimated"
			name="estimated_expiry"
			type="date"
			value={str('estimated_expiry')}
		/>
	</div>
	<div class="field">
		<label for="{idPrefix}-opened">{m.field_opened_on()}</label>
		<input id="{idPrefix}-opened" name="opened_on" type="date" defaultValue={str('opened_on')} />
	</div>
</div>
<div class="grid2">
	<div class="field">
		<label for="{idPrefix}-acquired">{m.field_acquired_on()}</label>
		<input
			id="{idPrefix}-acquired"
			name="acquired_on"
			type="date"
			defaultValue={str('acquired_on')}
		/>
	</div>
	<div class="field">
		<label for="{idPrefix}-precision">{m.field_acquired_precision()}</label>
		<select
			id="{idPrefix}-precision"
			name="acquired_precision"
			value={str('acquired_precision') || 'day'}
		>
			<option value="day">{m.precision_day()}</option>
			<option value="month">{m.precision_month()}</option>
			<option value="year">{m.precision_year()}</option>
		</select>
	</div>
</div>
<div class="grid2">
	<div class="field">
		<label for="{idPrefix}-price">{m.field_price()}</label>
		<input id="{idPrefix}-price" name="price" inputmode="decimal" defaultValue={str('price')} />
	</div>
	<div class="field">
		<label for="{idPrefix}-currency">{m.field_currency()}</label>
		<input id="{idPrefix}-currency" name="currency" maxlength="3" defaultValue={str('currency')} />
	</div>
</div>
<div class="field">
	<label for="{idPrefix}-vendor">{m.field_vendor()}</label>
	<input id="{idPrefix}-vendor" name="vendor" defaultValue={str('vendor')} />
</div>
<div class="field">
	<label for="{idPrefix}-notes">{m.field_notes()}</label>
	<input id="{idPrefix}-notes" name="notes" defaultValue={str('notes')} />
</div>
