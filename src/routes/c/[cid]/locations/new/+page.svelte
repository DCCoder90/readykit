<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import LocationForm from '#lib/components/LocationForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{m.location_add()} · {data.collection.name}</title></svelte:head>

<main class="page narrow">
	<h1>{m.location_add()}</h1>
	<FormError error={form?.error} issues={form?.issues} />
	<form method="post">
		<LocationForm
			tree={data.tree}
			values={(form?.values as Record<string, string>) ?? { parent_id: data.parentId }}
			submitLabel={m.action_save()}
		/>
	</form>
</main>
