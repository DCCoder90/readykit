<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import { fmtDate, fmtNumber } from '#lib/format.ts';
	import { dueState } from '#lib/dates.ts';
	import LocationOptions from '#lib/components/LocationOptions.svelte';
	import TagInput from '#lib/components/TagInput.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
	const f = $derived(data.query.filters);

	const STATUS = {
		active: m.status_active,
		on_order: m.status_on_order,
		retired: m.status_retired
	} as const;
	const ATTENTION = {
		overdue: m.items_att_overdue,
		due_soon: m.items_att_due_soon,
		expiring: m.items_att_expiring,
		expired: m.items_att_expired,
		restock: m.items_att_restock
	} as const;
	const COLS = [
		{ key: 'name', label: m.items_col_item },
		{ key: 'location', label: m.items_col_location },
		{ key: 'quantity', label: m.items_col_qty },
		{ key: 'due', label: m.items_col_due },
		{ key: 'expiry', label: m.items_col_expiry },
		{ key: 'updated', label: m.items_col_updated }
	] as const;

	/** Label and value of an active filter chip. */
	function chipText(filter: string, value: string): string {
		const named = (list: { id: string; name: string }[]) =>
			list.find((x) => x.id === value)?.name ?? value;
		switch (filter) {
			case 'q':
				return m.items_chip_text({ text: value });
			case 'location':
				return m.items_chip_pair({ label: m.field_location(), value: named(data.tree) });
			case 'category':
				return m.items_chip_pair({ label: m.field_category(), value: named(data.categories) });
			case 'tags':
				return m.items_chip_pair({ label: m.field_tag(), value: named(data.tags) });
			case 'status':
				return m.items_chip_pair({
					label: m.field_status(),
					value: STATUS[value as keyof typeof STATUS]?.() ?? value
				});
			case 'consumable':
				return m.items_chip_pair({
					label: m.field_consumable(),
					value: value === 'yes' ? m.filter_yes() : m.filter_no()
				});
			case 'attention':
				return m.items_chip_pair({
					label: m.items_attention_label(),
					value: ATTENTION[value as keyof typeof ATTENTION]?.() ?? value
				});
			default:
				return m.items_chip_kits();
		}
	}

	// "Save view": the dialog's contents exist only while it is open
	let viewDialog: HTMLDialogElement | undefined = $state();
	let viewOpen = $state(false);
	let viewError = $state<{ error?: string; issues?: { path: string; message: string }[] } | null>(
		null
	);
	async function openViewDialog() {
		viewError = null;
		viewOpen = true;
		await tick();
		viewDialog?.showModal();
	}
	function closeViewDialog() {
		viewDialog?.close();
	}

	// bulk tagging: the rows chosen on this page (ids no longer listed drop out)
	let picked = $state<string[]>([]);
	const selected = $derived(picked.filter((id) => data.items.some((i) => i.id === id)));
	const allPicked = $derived(
		data.items.length > 0 && data.items.every((i) => selected.includes(i.id))
	);
	/** "Remove tags" offers the tags the selected items have. */
	const removable = $derived.by(() => {
		const on = new Set(selected.flatMap((id) => data.itemTags[id] ?? []));
		return data.tags.filter((t) => on.has(t.id));
	});
	function pickAll(on: boolean) {
		picked = on ? data.items.map((i) => i.id) : [];
	}

	const tone = (date: string | null) => {
		const s = dueState(date, data.today, data.soonDays);
		return s === 'overdue' ? 'overdue' : s === 'due' || s === 'soon' ? 'due' : '';
	};
</script>

<svelte:head><title>{m.nav_items()} · {data.collection.name}</title></svelte:head>

<main class="page wide">
	<div class="row spread">
		<h1>{m.nav_items()}</h1>
		{#if data.canWrite}
			<span class="row">
				<a class="btn" href="{base}/items/import" data-testid="import-csv">
					{m.items_import_csv()}
				</a>
				<a class="btn primary" href="{base}/items/new">{m.item_add()}</a>
			</span>
		{/if}
	</div>
	<form method="get" class="card stack toolbar" role="search">
		<div class="searchrow">
			<label for="q" class="visually-hidden">{m.search_label()}</label>
			<input id="q" name="q" type="search" value={f.q} placeholder={m.search_placeholder()} />
			<button type="submit" class="primary">{m.search_submit()}</button>
		</div>
		<details
			open={!!(
				f.location ||
				f.category ||
				f.tags ||
				f.status ||
				f.consumable ||
				f.kits ||
				f.attention ||
				data.query.sort
			)}
		>
			<summary>{m.search_filters()}</summary>
			<div class="filters">
				<div class="field">
					<label for="f-location">{m.field_location()}</label>
					<select id="f-location" name="location" value={f.location ?? ''}>
						<option value="">{m.filter_any()}</option>
						<LocationOptions tree={data.tree} />
					</select>
				</div>
				<div class="field">
					<label for="f-category">{m.field_category()}</label>
					<select id="f-category" name="category" value={f.category ?? ''}>
						<option value="">{m.filter_any()}</option>
						{#each data.categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
					</select>
				</div>
				<TagInput
					name="tag"
					tags={data.tags}
					selected={f.tags ?? []}
					label={m.field_tags()}
					inputId="f-tag"
				/>
				<div class="field">
					<label for="f-status">{m.field_status()}</label>
					<select id="f-status" name="status" value={f.status ?? ''}>
						<option value="">{m.filter_any()}</option>
						{#each Object.entries(STATUS) as [v, label] (v)}<option value={v}>
								{label()}
							</option>{/each}
					</select>
				</div>
				<div class="field">
					<label for="f-consumable">{m.field_consumable()}</label>
					<select id="f-consumable" name="consumable" value={f.consumable ?? ''}>
						<option value="">{m.filter_any()}</option>
						<option value="yes">{m.filter_yes()}</option>
						<option value="no">{m.filter_no()}</option>
					</select>
				</div>
				<div class="field">
					<label for="f-attention">{m.items_attention_label()}</label>
					<select id="f-attention" name="attention" value={f.attention ?? ''}>
						<option value="">{m.filter_any()}</option>
						{#each Object.entries(ATTENTION) as [v, label] (v)}<option value={v}>
								{label()}
							</option>{/each}
					</select>
				</div>
				<div class="field">
					<label for="f-sort">{m.items_sort_label()}</label>
					<select id="f-sort" name="sort" value={data.query.sort?.key ?? ''}>
						<option value="">{m.items_sort_default()}</option>
						{#each COLS as c (c.key)}<option value={c.key}>{c.label()}</option>{/each}
					</select>
				</div>
				<div class="field">
					<label for="f-dir">{m.items_dir_label()}</label>
					<select id="f-dir" name="dir" value={data.query.sort?.dir ?? ''}>
						<option value="">{m.items_dir_default()}</option>
						<option value="asc">{m.items_dir_asc()}</option>
						<option value="desc">{m.items_dir_desc()}</option>
					</select>
				</div>
			</div>
			<label class="check">
				<input type="checkbox" name="kits" value="1" checked={f.kits} />{m.filter_kits_only()}
			</label>
		</details>
	</form>

	{#if data.chips.length}
		<ul class="chips filterchips" aria-label={m.items_chips_label()}>
			{#each data.chips as c (`${c.filter}:${c.value}`)}
				<li>
					<a class="chip" href={c.href}>
						{chipText(c.filter, c.value)}<span class="x" aria-hidden="true">×</span><span
							class="visually-hidden"
						>
							{m.items_chip_remove()}
						</span>
					</a>
				</li>
			{/each}
			{#if data.chips.length > 1}
				<li><a class="chip clear" href={data.clearHref}>{m.items_clear_filters()}</a></li>
			{/if}
		</ul>
	{/if}

	<div class="row spread results">
		<p class="small muted" aria-live="polite">{m.search_results({ count: data.items.length })}</p>
		<div class="row">
			<button type="button" onclick={openViewDialog} data-testid="save-view">
				{m.views_open_dialog()}
			</button>
			{#if data.items.length}
				<a class="btn" href={data.exportHref} download data-testid="export-csv">
					{m.items_export_csv()}
				</a>
			{/if}
		</div>
	</div>
	{#if form && 'viewSaved' in form}
		<p class="ok small" role="status">{m.views_created()}</p>
	{/if}
	{#if data.capped}
		<p class="warn small" data-testid="items-capped">{m.items_capped({ count: data.limit })}</p>
	{/if}
	{#if data.items.length}
		<div class="tablewrap">
			<table class="datatable" data-testid="items-table">
				<caption class="visually-hidden">{m.items_table_caption()}</caption>
				<thead>
					<tr>
						{#each COLS as c, ci (c.key)}
							{@const dir = data.sortLinks[c.key].dir}
							<th
								scope="col"
								class:num={c.key === 'quantity'}
								aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}
							>
								{#if ci === 0 && data.canWrite}<input
										type="checkbox"
										class="pick"
										aria-label={m.items_select_all()}
										checked={allPicked}
										indeterminate={selected.length > 0 && !allPicked}
										onchange={(e) => pickAll(e.currentTarget.checked)}
									/>{/if}
								<a href={data.sortLinks[c.key].href}>
									{c.label()}<span class="arrow" aria-hidden="true">
										{dir === 'asc' ? '▲' : dir === 'desc' ? '▼' : ''}
									</span>
								</a>
							</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each data.items as i (i.id)}
						<tr>
							<td class="c-item">
								{#if data.canWrite}<input
										type="checkbox"
										class="pick"
										aria-label={m.items_select_row({ item: i.name })}
										value={i.id}
										bind:group={picked}
									/>{/if}
								{#if data.photos[i.id]}<img
										class="mini"
										src="{base}/files/{data.photos[i.id]}?v=thumb"
										alt=""
										width="40"
										height="40"
										loading="lazy"
									/>{/if}
								<a class="itemlink" href="{base}/items/{i.id}">{i.name}</a>
								{#if i.is_kit}<span class="badge">{m.item_kit_badge()}</span>{/if}
							</td>
							<td data-label={m.items_col_location()}>
								{i.parent_name ? m.items_in_kit({ kit: i.parent_name }) : i.location_path}
							</td>
							<td class="num" data-label={m.items_col_qty()}>{fmtNumber(i.qty)} {i.unit}</td>
							<td data-label={m.items_col_due()}>
								{#if i.next_due}<span class="badge {tone(i.next_due)}">
										{fmtDate(i.next_due)}
									</span>{/if}
							</td>
							<td data-label={m.items_col_expiry()}>
								{#if i.earliest_expiry}<span
										class="badge"
										class:expired={i.earliest_expiry < data.today}
									>
										{fmtDate(i.earliest_expiry)}
									</span>{/if}
							</td>
							<td data-label={m.items_col_updated()}>{fmtDate(i.updated_on)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else}
		<p class="empty">{m.search_no_results()}</p>
	{/if}
	{#if form && 'bulkMoved' in form}
		<p class="ok small" role="status" data-testid="bulk-moved">
			{m.bulk_move_done({ count: Number(form.bulkMoved) })}
		</p>
	{/if}
	{#if form && 'bulkChanged' in form}
		<p class="ok small" role="status" data-testid="bulk-done">
			{m.tags_bulk_done({ count: Number(form.bulkChanged) })}
		</p>
	{/if}
	{#if data.canWrite && selected.length}
		<form
			method="post"
			action={data.viewQuery ? `?${data.viewQuery}&/bulkTags` : '?/bulkTags'}
			class="card bulkbar"
			aria-label={m.tags_bulk_label()}
			data-testid="bulk-bar"
			use:enhance={() =>
				async ({ result, update }) => {
					await update();
					if (result.type === 'success') picked = [];
				}}
		>
			{#each selected as id (id)}<input type="hidden" name="item_id" value={id} />{/each}
			<div class="row spread">
				<strong aria-live="polite">{m.tags_bulk_selected({ count: selected.length })}</strong>
				<button type="button" class="linkish" onclick={() => pickAll(false)}>
					{m.tags_bulk_clear()}
				</button>
			</div>
			{#if form && 'error' in form && !('values' in form && form.values)}
				<FormError error={String(form.error)} issues={form.issues} />
			{/if}
			<div class="bulkfields">
				<TagInput
					name="add_tag"
					tags={data.tags}
					allowCreate
					label={m.tags_bulk_add()}
					inputId="bulk-add"
				/>
				<TagInput
					name="drop_tag"
					tags={removable}
					label={m.tags_bulk_remove()}
					inputId="bulk-remove"
				/>
				<button class="primary" type="submit">{m.tags_bulk_submit()}</button>
			</div>
		</form>
		<form
			method="post"
			action={data.viewQuery ? `?${data.viewQuery}&/bulkMove` : '?/bulkMove'}
			class="card bulkbar"
			aria-label={m.bulk_move_label()}
			data-testid="bulk-move"
			use:enhance={() =>
				async ({ result, update }) => {
					await update();
					if (result.type === 'success') picked = [];
				}}
		>
			{#each selected as id (id)}<input type="hidden" name="item_id" value={id} />{/each}
			<div class="row">
				<label for="bulk-target">{m.bulk_move_target()}</label>
				<select id="bulk-target" name="target" required>
					<option value="">{m.bulk_move_choose()}</option>
					<optgroup label={m.bulk_move_locations()}>
						<LocationOptions tree={data.tree} />
					</optgroup>
					{#if data.kits.length}
						<optgroup label={m.bulk_move_kits()}>
							{#each data.kits as k (k.id)}<option value="kit:{k.id}">{k.name}</option>{/each}
						</optgroup>
					{/if}
				</select>
				<button class="primary" type="submit">{m.bulk_move_submit()}</button>
			</div>
		</form>
	{/if}

	<dialog
		bind:this={viewDialog}
		class="viewdlg"
		aria-labelledby="h-view"
		onclose={() => (viewOpen = false)}
	>
		{#if viewOpen}
			<form
				method="post"
				action={data.viewQuery ? `?${data.viewQuery}&/saveView` : '?/saveView'}
				class="stack"
				use:enhance={() =>
					async ({ result, update }) => {
						if (result.type === 'success') {
							await update();
							closeViewDialog();
						} else if (result.type === 'failure') {
							viewError = (result.data as typeof viewError) ?? { error: 'internal' };
						} else await update();
					}}
			>
				<h2 id="h-view">{m.views_dialog_title()}</h2>
				<p class="small muted">{m.views_dialog_intro()}</p>
				<FormError error={viewError?.error} issues={viewError?.issues} />
				<input type="hidden" name="query" value={data.viewQuery} />
				<div class="field">
					<label for="view-title">{m.views_title_label()}</label>
					<!-- svelte-ignore a11y_autofocus -->
					<input
						id="view-title"
						name="name"
						required
						maxlength="60"
						autocomplete="off"
						aria-describedby="view-title-hint"
						autofocus
					/>
					<span class="hint" id="view-title-hint">{m.views_title_hint()}</span>
				</div>
				<div class="row">
					<button class="primary" type="submit">{m.views_submit()}</button>
					<button type="button" onclick={closeViewDialog}>{m.action_cancel()}</button>
				</div>
			</form>
		{/if}
	</dialog>
</main>

<style>
	.searchrow {
		display: flex;
		gap: 0.5rem;
	}
	.searchrow input {
		flex: 1;
	}
	.filters {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0 0.75rem;
	}
	@media (min-width: 768px) {
		.filters {
			grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
		}
	}
	.filterchips {
		margin-top: var(--gap);
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 2rem;
		padding: 0.2rem 0.7rem;
		border-radius: 99px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		font-size: 0.875rem;
		text-decoration: none;
	}
	.chip:hover {
		border-color: var(--accent);
	}
	.chip .x {
		color: var(--muted);
		font-weight: 700;
	}
	.chip.clear {
		color: var(--accent);
	}
	.results {
		margin-top: var(--gap);
	}
	.mini {
		width: 40px;
		height: 40px;
		object-fit: cover;
		border-radius: 6px;
		vertical-align: middle;
		margin-right: 0.5rem;
	}
	.viewdlg {
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		padding: 1.1rem 1.25rem;
		width: min(26rem, calc(100vw - 2rem));
		box-shadow: 0 10px 40px rgb(0 0 0 / 0.25);
	}
	.viewdlg::backdrop {
		background: rgb(0 0 0 / 0.4);
	}
	.viewdlg h2 {
		margin-top: 0;
	}
	.pick {
		width: 1.1rem;
		height: 1.1rem;
		min-height: 0;
		margin: 0 0.5rem 0 0;
		vertical-align: middle;
	}
	.bulkbar {
		position: sticky;
		bottom: calc(64px + env(safe-area-inset-bottom));
		z-index: 15;
		margin-top: var(--gap);
		box-shadow: 0 -4px 20px rgb(0 0 0 / 0.12);
	}
	@media (min-width: 768px) {
		.bulkbar {
			bottom: 0.75rem;
		}
	}
	.bulkfields {
		display: grid;
		gap: 0 0.75rem;
		align-items: end;
	}
	@media (min-width: 768px) {
		.bulkfields {
			grid-template-columns: 1fr 1fr auto;
		}
		.bulkfields button {
			margin-bottom: var(--gap);
		}
	}
	.linkish {
		border: 0;
		background: none;
		color: var(--accent);
		min-height: 0;
		padding: 0.25rem;
		text-decoration: underline;
	}
	.arrow {
		margin-left: 0.25rem;
		font-size: 0.7em;
	}
</style>
