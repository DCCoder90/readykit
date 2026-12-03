<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import TemplateEditor from '#lib/components/TemplateEditor.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{m.template_add()} · {data.collection.name}</title></svelte:head>

<main class="page narrow">
	<h1>{m.template_add()}</h1>
	<FormError error={form?.error} issues={form?.issues} />
	<form method="post" class="stack">
		<TemplateEditor tags={data.tags} categories={data.categories} submitLabel={m.action_save()} />
	</form>
</main>
