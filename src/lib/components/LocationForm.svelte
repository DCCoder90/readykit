<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import LocationOptions from './LocationOptions.svelte';

	let {
		tree,
		values = {},
		selfId = null,
		submitLabel
	}: {
		tree: { id: string; name: string; depth: number }[];
		values?: {
			name?: string;
			kind?: string;
			parent_id?: string | null;
			description?: string | null;
		};
		selfId?: string | null;
		submitLabel: string;
	} = $props();
</script>

<div class="field">
	<label for="name">{m.field_name()}</label>
	<input id="name" name="name" required defaultValue={values.name ?? ''} />
</div>
<div class="field">
	<label for="kind">{m.field_location_kind()}</label>
	<select id="kind" name="kind" value={values.kind ?? 'area'}>
		<option value="area">{m.location_kind_area()}</option>
		<option value="room">{m.location_kind_room()}</option>
		<option value="container">{m.location_kind_container()}</option>
	</select>
</div>
<div class="field">
	<label for="parent_id">{m.field_parent_location()}</label>
	<select id="parent_id" name="parent_id" value={values.parent_id ?? ''}>
		<option value="">{m.location_no_parent()}</option>
		<LocationOptions {tree} exclude={selfId} />
	</select>
</div>
<div class="field">
	<label for="description">{m.field_description()}</label>
	<textarea id="description" name="description">{values.description ?? ''}</textarea>
</div>
<button class="primary" type="submit">{submitLabel}</button>
