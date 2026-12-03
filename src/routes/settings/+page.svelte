<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{m.user_settings()} · {m.app_name()}</title></svelte:head>

<main class="page narrow">
	<p><a href="/">{m.back_home()}</a></p>
	<h1>{m.user_settings()}</h1>
	<FormError error={form?.error} />
	{#if form?.saved}<p class="ok" role="status">{m.saved()}</p>{/if}
	<form method="post" class="card stack">
		<div class="field">
			<label for="name">{m.field_name()}</label>
			<input id="name" name="name" required defaultValue={data.me.name} />
		</div>
		<div class="field">
			<label for="unit_system">{m.field_unit_system()}</label>
			<select id="unit_system" name="unit_system" value={data.me.unit_system}>
				<option value="metric">{m.unit_system_metric()}</option>
				<option value="imperial">{m.unit_system_imperial()}</option>
			</select>
		</div>
		<button class="primary" type="submit">{m.action_save()}</button>
	</form>
</main>
