<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
	const plan = $derived(form && 'plan' in form ? form.plan : null);
	const done = $derived(form && 'done' in form ? form.done : null);
	const toWrite = $derived(plan ? plan.counts.create + plan.counts.update : 0);

	const actionLabel = (a: string) =>
		a === 'create'
			? m.import_action_create()
			: a === 'update'
				? m.import_action_update()
				: a === 'unchanged'
					? m.import_action_unchanged()
					: m.import_action_error();
</script>

<svelte:head><title>{m.import_title()} · {data.collection.name}</title></svelte:head>

<main class="page stack">
	<h1>{m.import_title()}</h1>
	<p class="muted">{m.import_intro()}</p>
	<p>
		<a href="{base}/items/import/template.csv" download data-testid="import-template">
			{m.import_template()}
		</a>
	</p>
	<FormError
		error={form && 'error' in form ? form.error : null}
		issues={form && 'issues' in form ? form.issues : []}
	/>

	{#if done}
		<div class="card stack" data-testid="import-done" role="status">
			<p>
				{m.import_done({
					created: done.counts.create,
					updated: done.counts.update,
					unchanged: done.counts.unchanged
				})}
			</p>
			<a class="btn primary" href="{base}/items">{m.import_view_items()}</a>
		</div>
	{/if}

	<form
		method="post"
		action="?/preview"
		enctype="multipart/form-data"
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
		class="card stack"
	>
		<div class="field">
			<label for="import-file">{m.import_file()}</label>
			<input id="import-file" name="file" type="file" accept=".csv,text/csv" />
		</div>
		<div class="field">
			<label for="import-paste">{m.import_paste()}</label>
			<textarea id="import-paste" name="csv" rows="4" spellcheck="false"></textarea>
		</div>
		<button class="btn" type="submit">{m.import_preview()}</button>
	</form>

	{#if plan}
		<section class="card stack" data-testid="import-plan">
			<p class="row wrap" data-testid="import-counts">
				<span class="badge">{m.import_count_create({ count: plan.counts.create })}</span>
				<span class="badge">{m.import_count_update({ count: plan.counts.update })}</span>
				<span class="badge">{m.import_count_unchanged({ count: plan.counts.unchanged })}</span>
				{#if plan.counts.error}
					<span class="badge overdue">{m.import_count_error({ count: plan.counts.error })}</span>
				{/if}
			</p>
			{#if plan.new_locations.length}
				<p class="small">{m.import_new_locations({ names: plan.new_locations.join(', ') })}</p>
			{/if}
			{#if plan.new_categories.length}
				<p class="small">{m.import_new_categories({ names: plan.new_categories.join(', ') })}</p>
			{/if}
			{#if plan.new_tags.length}
				<p class="small">{m.import_new_tags({ names: plan.new_tags.join(', ') })}</p>
			{/if}
			{#if plan.ignored_columns.length}
				<p class="small muted">{m.import_ignored({ names: plan.ignored_columns.join(', ') })}</p>
			{/if}

			<ul class="list" data-testid="import-rows">
				{#each plan.rows as r (r.line)}
					<li data-action={r.action}>
						<div class="row spread">
							<span>
								<span class="muted small">{m.import_line({ line: r.line })}</span>
								{r.name}
							</span>
							<span class="badge" class:overdue={r.action === 'error'}>
								{actionLabel(r.action)}
							</span>
						</div>
						{#if r.changes.length}
							<div class="small muted">{m.import_changes({ fields: r.changes.join(', ') })}</div>
						{/if}
						{#each r.errors as e (e)}<div class="small" data-testid="import-error">{e}</div>{/each}
						{#each r.notes as n (n)}<div class="small muted">{n}</div>{/each}
					</li>
				{/each}
			</ul>

			{#if plan.counts.error}
				<p>{m.import_fix_errors()}</p>
			{:else if !toWrite}
				<p>{m.import_nothing()}</p>
			{/if}
			<form method="post" action="?/apply" use:enhance>
				<textarea name="csv" hidden>{form && 'csv' in form ? form.csv : ''}</textarea>
				<button class="btn primary" type="submit" disabled={!!plan.counts.error || !toWrite}>
					{m.import_apply({ count: toWrite })}
				</button>
			</form>
		</section>
	{/if}
</main>
