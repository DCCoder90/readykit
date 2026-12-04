<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
	const checked = (id: string) => !data.preselect.length || data.preselect.includes(id);
</script>

<svelte:head><title>{m.labels_title()} · {data.collection.name}</title></svelte:head>

<main class="page narrow">
	<h1>{m.labels_title()}</h1>
	<p class="small muted">{m.labels_intro()}</p>
	{#if data.tree.length}
		<form method="get" action="{base}/labels.pdf" target="_blank" class="stack">
			<fieldset class="card stack">
				<legend>{m.labels_which()}</legend>
				{#each data.tree as l (l.id)}
					<label class="check" style:padding-inline-start="{l.depth * 1.25}rem">
						<input type="checkbox" name="location" value={l.id} checked={checked(l.id)} />{l.name}
					</label>
				{/each}
			</fieldset>
			<div class="field">
				<label for="paper">{m.labels_paper()}</label>
				<select id="paper" name="paper">
					<option value="letter">{m.labels_paper_letter()}</option>
					<option value="a4">{m.labels_paper_a4()}</option>
				</select>
			</div>
			<button class="primary" type="submit">{m.labels_make()}</button>
		</form>
	{:else}
		<p class="empty">{m.labels_none()}</p>
	{/if}
</main>
