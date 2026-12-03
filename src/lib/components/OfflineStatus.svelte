<script lang="ts">
	import { onMount } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { fmtBytes, fmtDateTime } from '#lib/format.ts';
	import type { OfflineStatus } from '#lib/offline/client.ts';

	let status = $state<OfflineStatus | null>(null);
	onMount(() => {
		void import('#lib/offline/client.ts').then(async (c) => (status = await c.offlineStatus()));
	});
</script>

<section class="card stack" aria-labelledby="h-offline" data-testid="offline-status">
	<h2 id="h-offline">{m.offline_status_title()}</h2>
	{#if status?.generated_at}
		<p>
			{m.offline_as_of({ when: fmtDateTime(status.generated_at) })}
			{m.offline_storage({
				files: status.files,
				size: fmtBytes(status.file_bytes)
			})}{#if status.usage !== null && status.quota}
				· {m.offline_storage_used({
					used: fmtBytes(status.usage),
					quota: fmtBytes(status.quota)
				})}{/if}
		</p>
		<p><a href="/offline" data-sveltekit-reload>{m.offline_open_view()}</a></p>
	{:else if status}
		<p class="muted">{m.offline_status_none()}</p>
	{/if}
	<p class="small muted">{m.offline_install_hint()}</p>
</section>
