<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import TemplateEditor from '#lib/components/TemplateEditor.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
</script>

<svelte:head><title>{data.template.name} · {m.templates_title()}</title></svelte:head>

<main class="page narrow">
	<p class="small muted"><a href="{base}/templates">{m.templates_title()}</a></p>
	<h1>{data.template.name}</h1>
	{#if data.kits.length}
		<p class="small">{m.template_used_by()}</p>
		<ul class="list">
			{#each data.kits as k (k.id)}<li>
					<a class="rowlink" href="{base}/items/{k.id}">{k.name}</a>
				</li>{/each}
		</ul>
	{/if}
	<FormError error={form?.error} issues={form?.issues} />
	{#if form && 'saved' in form}<p class="ok" role="status">{m.saved()}</p>{/if}
	{#if data.canWrite}
		{#key data.template.updated_at}
			<form method="post" action="?/update" class="stack">
				<TemplateEditor
					values={data.template}
					tags={data.tags}
					categories={data.categories}
					submitLabel={m.action_save()}
				/>
			</form>
		{/key}
		<form method="post" action="?/delete" class="actions">
			<button class="danger" type="submit">{m.template_delete()}</button>
		</form>
	{:else}
		<ul class="list">
			{#each data.template.lines as l (l.id)}<li>{l.label} × {l.required_qty}</li>{/each}
		</ul>
	{/if}
</main>
