<script lang="ts">
	import { parseChecklist } from '#lib/checklist.ts';

	let {
		source,
		interactive = false,
		idPrefix = 'cl'
	}: { source: string | null; interactive?: boolean; idPrefix?: string } = $props();
	const lines = $derived(parseChecklist(source));
</script>

{#if lines.length}
	<ul class="checklist">
		{#each lines as line, i (i)}
			<li>
				{#if line.kind === 'step' && interactive}
					<label class="check"><input type="checkbox" id="{idPrefix}-{i}" />{line.text}</label>
				{:else if line.kind === 'step'}
					<span aria-hidden="true">☐</span>
					{line.text}
				{:else}
					<span class="muted">{line.text}</span>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	.checklist {
		list-style: none;
		padding: 0;
		margin: 0.5rem 0;
	}
	.checklist li {
		padding: 0.15rem 0;
	}
</style>
