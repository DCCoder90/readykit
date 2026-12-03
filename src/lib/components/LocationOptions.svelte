<script lang="ts">
	let {
		tree,
		exclude = null
	}: { tree: { id: string; name: string; depth: number }[]; exclude?: string | null } = $props();
</script>

{#each tree as l (l.id)}
	{#if l.id !== exclude}
		<option value={l.id}>{'  '.repeat(l.depth)}{l.name}</option>
	{/if}
{/each}
