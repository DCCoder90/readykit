<script lang="ts">
	import { onMount } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let timezone = $state('UTC');
	onMount(() => {
		// the browser's zone when the list has it (an alias such as Etc/UTC may not be there)
		const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
		if (own && data.timezones.includes(own)) timezone = own;
	});
</script>

<svelte:head><title>{m.collection_new_title()} · {m.app_name()}</title></svelte:head>

<main class="page narrow">
	<h1>{m.collection_new_title()}</h1>
	<p class="muted">{m.collection_new_body()}</p>
	<FormError error={form?.error} issues={form?.issues} />
	<form method="post">
		<div class="field">
			<label for="name">{m.field_name()}</label>
			<input id="name" name="name" required placeholder={m.collection_name_placeholder()} />
		</div>
		<div class="field">
			<label for="timezone">{m.field_timezone()}</label>
			<select id="timezone" name="timezone" bind:value={timezone}>
				{#each data.timezones as tz (tz)}<option value={tz}>{tz}</option>{/each}
			</select>
		</div>
		<fieldset>
			<legend>{m.field_unit_system()}</legend>
			<label class="check">
				<input
					type="radio"
					name="default_unit_system"
					value="metric"
					checked
				/>{m.unit_system_metric()}
			</label>
			<label class="check">
				<input type="radio" name="default_unit_system" value="imperial" />{m.unit_system_imperial()}
			</label>
		</fieldset>
		<button class="primary" type="submit">{m.collection_create()}</button>
	</form>
</main>
