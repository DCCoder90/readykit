<script lang="ts">
	import { onMount } from 'svelte';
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
	type Row = { key: number; kind: string; tag: string; category: string; name: string };
	const MAX = 20;
	const KINDS = ['tag', 'tag_not', 'category', 'category_not', 'name', 'name_not'] as const;
	const kindLabel: Record<(typeof KINDS)[number], () => string> = {
		tag: m.group_rule_kind_tag,
		tag_not: m.group_rule_kind_tag_not,
		category: m.group_rule_kind_category,
		category_not: m.group_rule_kind_category_not,
		name: m.group_rule_kind_name,
		name_not: m.group_rule_kind_name_not
	};

	/** Saved (or just-posted) conditions plus one blank row to add another. */
	function initialRows(): Row[] {
		const rule = (values.rule ?? {}) as { conditions?: unknown };
		const conds = Array.isArray(rule.conditions) ? rule.conditions : [];
		const rows = conds.map((c, i) => {
			const cond = (c ?? {}) as Record<string, unknown>;
			const f = toText(cond.field) || 'tag';
			const row = { key: i, kind: cond.negate ? `${f}_not` : f, tag: '', category: '', name: '' };
			if (f === 'tag' || f === 'category' || f === 'name') row[f] = toText(cond.value);
			return row;
		});
		if (rows.length < MAX) rows.push(blank(rows.length));
		return rows;
	}
	let rows = $state(initialRows());
	let nextKey = rows.length;
	// svelte-ignore state_referenced_locally
	let mode = $state(toText((values.rule as { mode?: unknown } | undefined)?.mode) || 'all');
	let membership = $state(v('membership') || 'manual');
	// Without JavaScript every row shows all three value controls; the kind picks one.
	let enhanced = $state(false);
	onMount(() => (enhanced = true));

	function blank(key: number): Row {
		return { key, kind: 'tag', tag: '', category: '', name: '' };
	}
	const fieldOf = (kind: string) => kind.split('_')[0];
	const show = (row: Row, f: string) => !enhanced || fieldOf(row.kind) === f;
	function addRow() {
		if (rows.length < MAX) rows.push(blank(nextKey++));
	}
	function removeRow(i: number) {
		rows.splice(i, 1);
		if (!rows.length) addRow();
	}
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
		<div class="row wrap" role="radiogroup" aria-label={m.group_rule_mode()}>
			<span class="small">{m.group_rule_mode()}</span>
			<label class="check">
				<input type="radio" name="rule_mode" value="all" bind:group={mode} />{m.group_rule_all()}
			</label>
			<label class="check">
				<input type="radio" name="rule_mode" value="any" bind:group={mode} />{m.group_rule_any()}
			</label>
		</div>
		<ol class="conditions" data-testid="group-conditions">
			{#each rows as row, i (row.key)}
				{@const n = i + 1}
				<li class="cond">
					<select name="rule_kind_{i}" aria-label={m.group_rule_kind({ n })} bind:value={row.kind}>
						{#each KINDS as k (k)}<option value={k}>{kindLabel[k]()}</option>{/each}
					</select>
					{#if show(row, 'tag')}
						<select
							name="rule_tag_{i}"
							aria-label={m.group_rule_tag_for({ n })}
							bind:value={row.tag}
						>
							<option value="">{m.group_rule_choose()}</option>
							{#each tags as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
							{#if row.tag && !tags.some((t) => t.id === row.tag)}
								<option value={row.tag}>{m.template_removed_tag()}</option>
							{/if}
						</select>
					{/if}
					{#if show(row, 'category')}
						<select
							name="rule_category_{i}"
							aria-label={m.group_rule_category_for({ n })}
							bind:value={row.category}
						>
							<option value="">{m.group_rule_choose()}</option>
							{#each categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
							{#if row.category && !categories.some((c) => c.id === row.category)}
								<option value={row.category}>{m.template_removed_category()}</option>
							{/if}
						</select>
					{/if}
					{#if show(row, 'name')}
						<input
							name="rule_name_{i}"
							aria-label={m.group_rule_text_for({ n })}
							maxlength="100"
							bind:value={row.name}
						/>
					{/if}
					{#if enhanced}
						<button
							type="button"
							aria-label={m.group_rule_remove({ n })}
							onclick={() => removeRow(i)}
						>
							×
						</button>
					{/if}
				</li>
			{/each}
		</ol>
		{#if enhanced && rows.length < MAX}
			<button type="button" class="add" onclick={addRow}>{m.group_rule_add()}</button>
		{/if}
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
	.conditions {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.cond {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}
	.cond > select,
	.cond > input {
		flex: 1 1 10rem;
		min-width: 0;
	}
	.add {
		align-self: flex-start;
	}
	.dim {
		opacity: 0.6;
	}
</style>
