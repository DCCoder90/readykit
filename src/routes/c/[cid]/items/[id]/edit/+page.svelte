<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import ItemForm from '#lib/components/ItemForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{m.action_edit()} · {data.item.name}</title></svelte:head>

<main class="page narrow">
	<h1>{m.item_edit_title({ name: data.item.name })}</h1>
	<FormError error={form?.error} issues={form?.issues} />
	<form method="post">
		<ItemForm
			values={(form?.values as Record<string, unknown>) ?? data.values}
			{...data.options}
			selfId={data.item.id}
			submitLabel={m.action_save()}
		/>
	</form>
</main>
