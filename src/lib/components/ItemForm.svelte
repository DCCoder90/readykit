<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import LocationOptions from './LocationOptions.svelte';
	import TagInput from './TagInput.svelte';
	import { toText } from '#lib/text.ts';

	type V = Record<string, unknown>;
	let {
		values = {},
		tree,
		categories,
		tags,
		kits,
		templates,
		units,
		selfId = null,
		submitLabel
	}: {
		values?: V;
		tree: { id: string; name: string; depth: number }[];
		categories: { id: string; name: string }[];
		tags: { id: string; name: string; color?: string | null }[];
		kits: { id: string; name: string }[];
		templates: { id: string; name: string }[];
		units: string[];
		selfId?: string | null;
		submitLabel: string;
	} = $props();

	const str = (k: string) => toText(values[k]);
	const flag = (k: string) =>
		values[k] === 1 || values[k] === true || values[k] === '1' || values[k] === 'on';
	// The form is created once per page load; later prop changes come with a new page.
	let tracking = $state(str('tracking') || 'simple');
	// svelte-ignore state_referenced_locally
	let placement = $state(values.parent_item_id ? 'kit' : 'location');
	let isKit = $state(flag('is_kit'));
	let restock = $state(flag('restock_flag'));
	let consumable = $state(flag('consumable'));
	// a new item switched to batches (dated stock) starts out consumable, until the box is touched
	// svelte-ignore state_referenced_locally
	// (saved items have an id; a posted form always has `unit`, the new-item defaults do not)
	let consumableTouched = !!values.id || 'unit' in values;
	function trackingChanged() {
		if (tracking === 'batched' && !consumableTouched) consumable = true;
	}
	const selectedTags = $derived(Array.isArray(values.tags) ? (values.tags as string[]) : []);
</script>

<div class="field">
	<label for="name">{m.field_name()}</label>
	<input id="name" name="name" required defaultValue={str('name')} />
</div>
<div class="field">
	<label for="purpose">{m.field_purpose()}</label>
	<input id="purpose" name="purpose" defaultValue={str('purpose')} />
</div>

<fieldset>
	<legend>{m.item_placement()}</legend>
	<label class="check">
		<input type="radio" bind:group={placement} value="location" />{m.item_in_location()}
	</label>
	<label class="check">
		<input type="radio" bind:group={placement} value="kit" />{m.item_in_kit()}
	</label>
	{#if placement === 'location'}
		<div class="field">
			<label for="location_id">{m.field_location()}</label>
			<select id="location_id" name="location_id" value={str('location_id')}>
				<option value="">{m.item_no_location()}</option>
				<LocationOptions {tree} />
			</select>
		</div>
	{:else}
		<div class="field">
			<label for="parent_item_id">{m.field_kit()}</label>
			<select id="parent_item_id" name="parent_item_id" value={str('parent_item_id')}>
				<option value="">{m.item_choose_kit()}</option>
				{#each kits.filter((k) => k.id !== selfId) as k (k.id)}<option value={k.id}>
						{k.name}
					</option>{/each}
			</select>
		</div>
	{/if}
</fieldset>

<div class="grid2">
	<div class="field">
		<label for="category_id">{m.field_category()}</label>
		<select id="category_id" name="category_id" value={str('category_id')}>
			<option value="">{m.none()}</option>
			{#each categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
		</select>
	</div>
	<div class="field">
		<label for="status">{m.field_status()}</label>
		<select id="status" name="status" value={str('status') || 'active'}>
			<option value="active">{m.status_active()}</option>
			<option value="on_order">{m.status_on_order()}</option>
			<option value="retired">{m.status_retired()}</option>
		</select>
	</div>
</div>

<TagInput
	name="tags"
	{tags}
	selected={selectedTags}
	text={str('tags_text')}
	allowCreate
	label={m.field_tags()}
	inputId="tags"
	hint={m.tags_hint()}
/>

<fieldset>
	<legend>{m.item_stock()}</legend>
	<label class="check">
		<input type="radio" name="tracking" bind:group={tracking} value="simple" />{m.tracking_simple()}
	</label>
	<label class="check">
		<input
			type="radio"
			name="tracking"
			bind:group={tracking}
			value="batched"
			onchange={trackingChanged}
		/>{m.tracking_batched()}
	</label>
	<p class="small muted">
		{tracking === 'batched' ? m.tracking_batched_hint() : m.tracking_simple_hint()}
	</p>
	<div class="grid2">
		<div class="field">
			<label for="unit">{m.field_unit()} <span class="hint">{m.field_unit_hint()}</span></label>
			<input id="unit" name="unit" list="unit-list" defaultValue={str('unit') || 'ea'} />
			<datalist id="unit-list">
				{#each units as u (u)}<option value={u}></option>{/each}
			</datalist>
		</div>
		{#if tracking === 'simple'}
			<div class="field">
				<label for="quantity">{m.field_quantity()}</label>
				<input
					id="quantity"
					name="quantity"
					inputmode="decimal"
					defaultValue={str('quantity') || '0'}
				/>
			</div>
		{/if}
	</div>
	<div class="grid2">
		<div class="field">
			<label for="size_amount">
				{m.field_size()} <span class="hint">{m.field_size_hint()}</span>
			</label>
			<input
				id="size_amount"
				name="size_amount"
				inputmode="decimal"
				defaultValue={str('size_amount')}
			/>
		</div>
		<div class="field">
			<label for="size_unit">{m.field_size_unit()}</label>
			<select id="size_unit" name="size_unit" value={str('size_unit')}>
				<option value="">{m.none()}</option>
				{#each units as u (u)}<option value={u}>{u}</option>{/each}
			</select>
		</div>
	</div>
	<div class="grid2">
		<div class="field">
			<label for="min_quantity">{m.field_min_quantity()}</label>
			<input
				id="min_quantity"
				name="min_quantity"
				inputmode="decimal"
				value={str('min_quantity')}
			/>
		</div>
		<div class="field">
			<label for="rotate_window_days">{m.field_rotate_window()}</label>
			<input
				id="rotate_window_days"
				name="rotate_window_days"
				inputmode="numeric"
				value={str('rotate_window_days')}
			/>
		</div>
	</div>
</fieldset>

<fieldset>
	<legend>{m.item_flags()}</legend>
	<label class="check">
		<input
			type="checkbox"
			name="restock_flag"
			value="1"
			bind:checked={restock}
		/>{m.field_restock_flag()}
	</label>
	{#if restock}
		<div class="field">
			<label for="restock_reason">{m.field_restock_reason()}</label>
			<input id="restock_reason" name="restock_reason" defaultValue={str('restock_reason')} />
		</div>
	{/if}
	{#if !isKit}
		<label class="check">
			<input
				type="checkbox"
				name="consumable"
				value="1"
				bind:checked={consumable}
				onchange={() => (consumableTouched = true)}
			/>{m.field_consumable()}
		</label>
		<p class="small muted">{m.field_consumable_hint()}</p>
	{/if}
	<label class="check">
		<input
			type="checkbox"
			name="needs_first_test"
			value="1"
			checked={flag('needs_first_test')}
		/>{m.field_needs_first_test()}
	</label>
	<label class="check">
		<input type="checkbox" name="is_kit" value="1" bind:checked={isKit} />{m.field_is_kit()}
	</label>
	{#if isKit && templates.length}
		<div class="field">
			<label for="kit_template_id">{m.field_kit_template()}</label>
			<select id="kit_template_id" name="kit_template_id" value={str('kit_template_id')}>
				<option value="">{m.none()}</option>
				{#each templates as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
			</select>
		</div>
	{/if}
</fieldset>

<div class="field">
	<label for="notes">{m.field_notes()}</label>
	<textarea id="notes" name="notes">{str('notes')}</textarea>
</div>
<button class="primary" type="submit">{submitLabel}</button>
