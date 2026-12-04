<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import ItemForm from '#lib/components/ItemForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const barcode = $derived(
		typeof form?.values?.barcode === 'string' ? form.values.barcode : data.barcode
	);
</script>

<svelte:head><title>{m.item_add()} · {data.collection.name}</title></svelte:head>

<main class="page narrow">
	<h1>{m.item_add()}</h1>
	<FormError error={form?.error} issues={form?.issues} />
	<form method="post">
		{#if barcode}
			<p class="notice">{m.item_new_with_barcode({ code: barcode })}</p>
			<input type="hidden" name="barcode" value={barcode} />
		{/if}
		<ItemForm
			values={(form?.values as Record<string, unknown>) ?? data.initial}
			{...data.options}
			submitLabel={m.action_save()}
		/>
	</form>
</main>
