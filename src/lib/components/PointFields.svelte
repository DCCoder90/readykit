<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { toText } from '#lib/text.ts';

	let { values = {}, idPrefix }: { values?: object; idPrefix: string } = $props();
	const v = (k: string) => toText((values as Record<string, unknown>)[k]);
	const checked = (k: string) => ['1', 'true', 'on'].includes(v(k));
</script>

<div class="field">
	<label for="{idPrefix}-name">{m.field_name()}</label>
	<input
		id="{idPrefix}-name"
		name="name"
		required
		defaultValue={v('name')}
		placeholder={m.point_name_placeholder()}
	/>
</div>
<div class="field">
	<label for="{idPrefix}-checklist">
		{m.field_checklist()} <span class="hint">{m.field_checklist_hint()}</span>
	</label>
	<textarea id="{idPrefix}-checklist" name="checklist">{v('checklist')}</textarea>
</div>
<div class="grid2">
	<div class="field">
		<label for="{idPrefix}-iv">{m.field_interval()}</label>
		<input
			id="{idPrefix}-iv"
			name="interval_value"
			inputmode="numeric"
			defaultValue={v('interval_value')}
		/>
	</div>
	<div class="field">
		<label for="{idPrefix}-iu">{m.field_interval_unit()}</label>
		<select id="{idPrefix}-iu" name="interval_unit" value={v('interval_unit')}>
			<option value="">{m.interval_none()}</option>
			<option value="days">{m.interval_days()}</option>
			<option value="months">{m.interval_months()}</option>
			<option value="years">{m.interval_years()}</option>
		</select>
	</div>
</div>
<label class="check">
	<input
		type="checkbox"
		name="cap_at_expiry"
		value="1"
		checked={checked('cap_at_expiry')}
	/>{m.field_cap_at_expiry()}
</label>
