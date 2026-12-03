<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDateTime } from '#lib/format.ts';
	import FormError from '#lib/components/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const typeLabel = (t: string) =>
		({
			item: m.trash_type_item(),
			location: m.trash_type_location(),
			batch: m.trash_type_batch(),
			attachment: m.trash_type_attachment(),
			category: m.trash_type_category(),
			tag: m.trash_type_tag(),
			kit_template: m.trash_type_kit_template(),
			group: m.trash_type_group(),
			inspection_point: m.trash_type_inspection_point(),
			notifier: m.trash_type_notifier()
		})[t] ?? t;
</script>

<svelte:head><title>{m.trash_title()} · {data.collection.name}</title></svelte:head>

<main class="page">
	<h1>{m.trash_title()}</h1>
	<p class="muted small">{m.trash_body()}</p>
	<FormError error={form?.error} />
	{#if data.entries.length}
		<ul class="list" data-testid="trash">
			{#each data.entries as e (e.type + e.id)}
				<li>
					<div class="row spread">
						<span>
							<span class="badge">{typeLabel(e.type)}</span>
							<strong>
								{e.name}
							</strong>{#if e.context}<span class="muted"> · {e.context}</span>{/if}
						</span>
						<span class="small muted">{fmtDateTime(e.deleted_at, data.collection.timezone)}</span>
					</div>
					{#if e.contents}<div class="small muted">
							{m.trash_with_contents({ count: e.contents })}
						</div>{/if}
					{#if data.canWrite}
						<div class="actions">
							<form method="post" action="?/restore" use:enhance>
								<input type="hidden" name="type" value={e.type} /><input
									type="hidden"
									name="id"
									value={e.id}
								/>
								<button type="submit">{m.trash_restore()}</button>
							</form>
							<form method="post" action="?/purge" use:enhance>
								<input type="hidden" name="type" value={e.type} /><input
									type="hidden"
									name="id"
									value={e.id}
								/>
								<button type="submit" class="danger">{m.trash_purge()}</button>
							</form>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">{m.trash_empty()}</p>
	{/if}
</main>
