<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtNumber } from '#lib/format.ts';
	import LocationOptions from '#lib/components/LocationOptions.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
</script>

<svelte:head><title>{m.nav_items()} · {data.collection.name}</title></svelte:head>

<main class="page">
	<div class="row spread">
		<h1>{m.nav_items()}</h1>
		{#if data.canWrite}<a class="btn primary" href="{base}/items/new">{m.item_add()}</a>{/if}
	</div>
	<form method="get" class="card stack" role="search">
		<label for="q" class="visually-hidden">{m.search_label()}</label>
		<input
			id="q"
			name="q"
			type="search"
			value={data.filters.q}
			placeholder={m.search_placeholder()}
		/>
		<details
			open={!!(
				data.filters.locationId ||
				data.filters.categoryId ||
				data.filters.tagId ||
				data.filters.status ||
				data.filters.kitsOnly
			)}
		>
			<summary>{m.search_filters()}</summary>
			<div class="grid2">
				<div class="field">
					<label for="f-location">{m.field_location()}</label>
					<select id="f-location" name="location" value={data.filters.locationId ?? ''}>
						<option value="">{m.filter_any()}</option>
						<LocationOptions tree={data.tree} />
					</select>
				</div>
				<div class="field">
					<label for="f-category">{m.field_category()}</label>
					<select id="f-category" name="category" value={data.filters.categoryId ?? ''}>
						<option value="">{m.filter_any()}</option>
						{#each data.categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
					</select>
				</div>
				<div class="field">
					<label for="f-tag">{m.field_tag()}</label>
					<select id="f-tag" name="tag" value={data.filters.tagId ?? ''}>
						<option value="">{m.filter_any()}</option>
						{#each data.tags as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
					</select>
				</div>
				<div class="field">
					<label for="f-status">{m.field_status()}</label>
					<select id="f-status" name="status" value={data.filters.status ?? ''}>
						<option value="">{m.filter_any()}</option>
						<option value="active">{m.status_active()}</option>
						<option value="on_order">{m.status_on_order()}</option>
						<option value="retired">{m.status_retired()}</option>
					</select>
				</div>
			</div>
			<label class="check">
				<input
					type="checkbox"
					name="kits"
					value="1"
					checked={data.filters.kitsOnly}
				/>{m.filter_kits_only()}
			</label>
		</details>
		<button type="submit" class="primary">{m.search_submit()}</button>
	</form>

	<p class="small muted" aria-live="polite">{m.search_results({ count: data.items.length })}</p>
	{#if data.items.length}
		<ul class="list">
			{#each data.items as i (i.id)}
				<li>
					<a class="rowlink" href="{base}/items/{i.id}">
						<span class="row">
							{#if data.photos[i.id]}<img
									class="mini"
									src="{base}/files/{data.photos[i.id]}?v=thumb"
									alt=""
									width="40"
									height="40"
									loading="lazy"
								/>{/if}
							<span>
								{i.name}
								{#if i.is_kit}<span class="badge">{m.item_kit_badge()}</span>{/if}
								<span class="small muted block">{i.parent_name ?? i.location_name ?? ''}</span>
							</span>
						</span>
						<span class="num">{fmtNumber(i.qty)} {i.unit}</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">{m.search_no_results()}</p>
	{/if}
</main>

<style>
	.mini {
		width: 40px;
		height: 40px;
		object-fit: cover;
		border-radius: 6px;
	}
	.block {
		display: block;
	}
</style>
