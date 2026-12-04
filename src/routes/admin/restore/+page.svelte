<script lang="ts">
	import { goto } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import { fmtDateTime } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let uploading = $state(false);
	let uploadError = $state<string | null>(null);
	let confirmText = $state('');

	async function upload(e: SubmitEvent) {
		e.preventDefault();
		const input = (e.currentTarget as HTMLFormElement).elements.namedItem(
			'backup'
		) as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		uploading = true;
		uploadError = null;
		try {
			const r = await fetch('/admin/restore/upload', {
				method: 'POST',
				body: file,
				headers: { 'content-type': 'application/gzip' }
			});
			const body = (await r.json().catch(() => ({ error: 'invalid_backup' }))) as {
				token?: string;
				error?: string;
			};
			if (!r.ok || !body.token) uploadError = body.error ?? 'invalid_backup';
			else await goto(`/admin/restore?token=${body.token}`, { invalidateAll: true });
		} catch {
			uploadError = 'invalid_backup';
		} finally {
			uploading = false;
		}
	}

	const counted = $derived(
		data.summary
			? [
					[m.restore_count_users(), data.summary.counts.users],
					[m.restore_count_collections(), data.summary.counts.collections],
					[m.restore_count_locations(), data.summary.counts.locations],
					[m.restore_count_items(), data.summary.counts.items],
					[m.restore_count_batches(), data.summary.counts.batches],
					[m.restore_count_inspections(), data.summary.counts.inspections],
					[m.restore_count_files(), data.summary.files]
				]
			: []
	);
</script>

<svelte:head><title>{m.restore_title()} · {m.app_name()}</title></svelte:head>

<main class="page narrow">
	<p><a href="/admin">{m.admin_title()}</a></p>
	<h1>{m.restore_title()}</h1>

	{#if !data.summary}
		{#if data.expired}<p class="error" role="alert">{m.restore_expired()}</p>{/if}
		<p>{m.restore_intro()}</p>
		<FormError error={uploadError} />
		<form class="card stack" onsubmit={upload}>
			<label>
				{m.restore_file()}
				<input type="file" name="backup" accept=".gz,application/gzip" required />
			</label>
			<button class="primary" type="submit" disabled={uploading}>
				{uploading ? m.restore_checking() : m.restore_check()}
			</button>
		</form>
		<noscript><p>{m.restore_needs_js()}</p></noscript>
	{:else}
		<section class="card stack" data-testid="restore-summary">
			<h2>{m.restore_summary()}</h2>
			<p>
				{m.restore_made({
					date: fmtDateTime(data.summary.manifest.created_at),
					version: data.summary.manifest.app_version
				})}
			</p>
			{#if data.summary.upgraded_from}<p>{m.restore_upgraded()}</p>{/if}
			<ul>
				{#each data.summary.manifest.collections as c (c.id)}<li>{c.name}</li>{/each}
			</ul>
			<dl class="facts">
				{#each counted as [label, n] (label)}
					<dt>{label}</dt>
					<dd>{n}</dd>
				{/each}
			</dl>
			{#if data.summary.missing_files}
				<p class="warn">{m.restore_missing_files({ count: data.summary.missing_files })}</p>
			{/if}
		</section>

		<FormError error={form?.error} />
		<form method="post" action="?/apply" class="card stack">
			<input type="hidden" name="token" value={data.token} />
			{#if data.empty}
				<p>{m.restore_empty_ok()}</p>
			{:else}
				<p class="warn">{m.restore_replace_warning()}</p>
				<label>
					{m.restore_type_phrase({ phrase: data.phrase })}
					<input name="confirm" autocomplete="off" bind:value={confirmText} />
				</label>
			{/if}
			<p>{m.restore_signout_note()}</p>
			<button
				class="primary danger"
				type="submit"
				disabled={!data.empty && confirmText.trim() !== data.phrase}
			>
				{data.empty ? m.restore_apply() : m.restore_replace()}
			</button>
		</form>
		<form method="post" action="?/cancel">
			<input type="hidden" name="token" value={data.token} />
			<button type="submit">{m.action_cancel()}</button>
		</form>
	{/if}
</main>
