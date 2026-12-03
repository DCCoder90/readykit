<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import LocationForm from '#lib/components/LocationForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{m.action_edit()} · {data.location.name}</title></svelte:head>

<main class="page narrow">
	<h1>{m.location_edit_title({ name: data.location.name })}</h1>
	<FormError error={form?.error} issues={form?.issues} />
	<form method="post">
		<LocationForm
			tree={data.tree}
			values={(form?.values as Record<string, string>) ?? data.location}
			selfId={data.location.id}
			submitLabel={m.action_save()}
		/>
	</form>
</main>
