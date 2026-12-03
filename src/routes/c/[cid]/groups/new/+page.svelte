<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import GroupForm from '#lib/components/GroupForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{m.group_add()} · {data.collection.name}</title></svelte:head>

<main class="page narrow">
	<h1>{m.group_add()}</h1>
	<FormError error={form?.error} issues={form?.issues} />
	<form method="post" class="stack">
		<GroupForm
			values={form?.values ?? {}}
			units={data.units}
			tags={data.tags}
			categories={data.categories}
			submitLabel={m.action_save()}
		/>
	</form>
</main>
