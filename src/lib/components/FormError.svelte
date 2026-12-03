<script lang="ts">
	import { errorText } from '#lib/i18n.ts';
	let {
		error,
		issues = []
	}: { error?: string | null; issues?: { path: string; message: string }[] } = $props();
</script>

{#if error}
	<div class="error" role="alert">
		<p>{errorText(error)}</p>
		{#if issues.length}
			<ul>
				{#each issues as issue (issue.path + issue.message)}
					<!-- i18n-ignore -->
					<li><code>{issue.path}</code> · {issue.message}</li>
				{/each}
			</ul>
		{/if}
	</div>
{/if}
