<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
</script>

<svelte:head><title>{m.templates_title()} · {data.collection.name}</title></svelte:head>

<main class="page">
	<div class="row spread">
		<h1>{m.templates_title()}</h1>
		{#if data.canWrite}<a class="btn primary" href="{base}/templates/new">
				{m.template_add()}
			</a>{/if}
	</div>
	<p class="small muted">{m.templates_body()}</p>
	{#if data.templates.length}
		<ul class="list">
			{#each data.templates as t (t.id)}
				<li>
					<a class="rowlink" href="{base}/templates/{t.id}">
						<span>{t.name}</span><span class="small muted">
							{m.template_counts({ lines: t.line_count, kits: t.kit_count })}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">{m.templates_empty()}</p>
	{/if}
</main>
