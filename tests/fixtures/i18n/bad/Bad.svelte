<script lang="ts">
	let count = $state(0);
</script>

<h1>Hard-coded heading</h1>
<input placeholder="Search items" />
<img src="/x.png" alt="A photo" />
<button aria-label="Close dialog" onclick={() => count++}>{count}</button>
{#if count > 2}
	<p>Too many clicks</p>
{/if}
