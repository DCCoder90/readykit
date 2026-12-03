<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const sections = $derived([
		{ kind: 'category', title: m.categories_title(), rows: data.categories },
		{ kind: 'tag', title: m.tags_title(), rows: data.tags }
	]);
</script>

<svelte:head><title>{m.taxonomy_title()} · {data.collection.name}</title></svelte:head>

<main class="page">
	<h1>{m.taxonomy_title()}</h1>
	<FormError error={form?.error} issues={form?.issues} />
	{#each sections as s (s.kind)}
		<section>
			<h2>{s.title}</h2>
			{#if s.rows.length}
				<ul class="list">
					{#each s.rows as r (r.id)}
						<li>
							{#if data.canWrite}
								<form method="post" action="?/update" use:enhance class="row">
									<input type="hidden" name="kind" value={s.kind} /><input
										type="hidden"
										name="id"
										value={r.id}
									/>
									<label class="visually-hidden" for="n-{r.id}">{m.field_name()}</label>
									<input id="n-{r.id}" name="name" defaultValue={r.name} style="flex:1" />
									<label class="visually-hidden" for="c-{r.id}">{m.field_color()}</label>
									<input
										id="c-{r.id}"
										name="color"
										type="color"
										value={r.color ?? '#888888'}
										style="width:3rem"
									/>
									<button type="submit">{m.action_save()}</button>
								</form>
								<form method="post" action="?/delete" use:enhance>
									<input type="hidden" name="kind" value={s.kind} /><input
										type="hidden"
										name="id"
										value={r.id}
									/>
									<button type="submit" class="danger">{m.action_delete()}</button>
								</form>
							{:else}
								<span class="badge" style:background={r.color ?? undefined}>{r.name}</span>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}<p class="empty">{m.taxonomy_empty()}</p>{/if}
			{#if data.canWrite}
				<form method="post" action="?/create" use:enhance class="row">
					<input type="hidden" name="kind" value={s.kind} />
					<label class="visually-hidden" for="new-{s.kind}">{m.field_name()}</label>
					<input
						id="new-{s.kind}"
						name="name"
						required
						placeholder={m.taxonomy_new_placeholder()}
						style="flex:1"
					/>
					<button type="submit" class="primary">{m.action_add()}</button>
				</form>
			{/if}
		</section>
	{/each}
</main>
