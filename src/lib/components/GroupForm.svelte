<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { toText } from '#lib/text.ts';

	let {
		values = {},
		units,
		tags,
		categories,
		submitLabel
	}: {
		values?: Record<string, unknown>;
		units: string[];
		tags: { id: string; name: string }[];
		categories: { id: string; name: string }[];
		submitLabel: string;
	} = $props();
	const v = (k: string) => toText(values[k]);
	const rule = $derived((values.rule ?? {}) as Record<string, unknown>);
	let membership = $state(v('membership') || 'manual');
</script>

<div class="field">
	<label for="g-name">{m.field_name()}</label>
	<input
		id="g-name"
		name="name"
		required
		defaultValue={v('name')}
		placeholder={m.group_name_placeholder()}
	/>
</div>
<div class="field">
	<label for="g-desc">{m.field_description()}</label>
	<input id="g-desc" name="description" defaultValue={v('description')} />
</div>
<div class="field">
	<label for="g-unit">{m.group_display_unit()}</label>
	<select id="g-unit" name="display_unit" required value={v('display_unit')}>
		<option value="" disabled>{m.group_choose_unit()}</option>
		{#each units as u (u)}<option value={u}>{u}</option>{/each}
	</select>
</div>
<div class="grid2">
	<div class="field">
		<label for="g-target">{m.group_target()} <span class="hint">{m.optional()}</span></label>
		<input
			id="g-target"
			name="target_amount"
			inputmode="decimal"
			defaultValue={v('target_amount')}
		/>
	</div>
	<div class="field">
		<label for="g-daily">{m.group_daily_need()} <span class="hint">{m.optional()}</span></label>
		<input id="g-daily" name="daily_need" inputmode="decimal" defaultValue={v('daily_need')} />
	</div>
</div>
<p class="small muted">{m.group_amounts_hint()}</p>
<fieldset>
	<legend>{m.group_membership()}</legend>
	<label class="check">
		<input
			type="radio"
			name="membership"
			value="manual"
			bind:group={membership}
		/>{m.group_manual()}
	</label>
	<label class="check">
		<input type="radio" name="membership" value="rule" bind:group={membership} />{m.group_rule()}
	</label>
	<div class="stack" class:dim={membership !== 'rule'}>
		<p class="small muted">{m.group_rule_hint()}</p>
		<div class="field">
			<label for="g-rname">{m.template_match_name()}</label>
			<input id="g-rname" name="rule_name" defaultValue={toText(rule.nameContains)} />
		</div>
		<div class="grid2">
			<div class="field">
				<label for="g-rtag">{m.field_tag()}</label>
				<select id="g-rtag" name="rule_tag" value={toText(rule.tag)}>
					<option value="">{m.filter_any()}</option>
					{#each tags as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
					{#if rule.tag && !tags.some((t) => t.id === rule.tag)}
						<option value={toText(rule.tag)}>{m.template_removed_tag()}</option>
					{/if}
				</select>
			</div>
			<div class="field">
				<label for="g-rcat">{m.field_category()}</label>
				<select id="g-rcat" name="rule_category" value={toText(rule.category)}>
					<option value="">{m.filter_any()}</option>
					{#each categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
					{#if rule.category && !categories.some((c) => c.id === rule.category)}
						<option value={toText(rule.category)}>{m.template_removed_category()}</option>
					{/if}
				</select>
			</div>
		</div>
	</div>
</fieldset>
<label class="check">
	<input
		type="checkbox"
		name="pinned"
		value="1"
		checked={values.pinned === 1 || values.pinned === '1'}
	/>{m.group_pin()}
</label>
<button class="primary" type="submit">{submitLabel}</button>

<style>
	.dim {
		opacity: 0.6;
	}
</style>
