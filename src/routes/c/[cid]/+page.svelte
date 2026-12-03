<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate, fmtNumber } from '#lib/format.ts';
	import { kitStateClass, kitStateText } from '#lib/labels.ts';
	import GroupTile from '#lib/components/GroupTile.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
	const d = $derived(data.dash);
	const empty = $derived(
		!d.overdue.length &&
			!d.dueSoon.length &&
			!d.expiring.length &&
			!d.rotateSoon.length &&
			!d.restock.length &&
			!d.needsFirstTest.length &&
			!d.kits.length
	);
</script>

<svelte:head><title>{data.collection.name} · {m.app_name()}</title></svelte:head>

<main class="page">
	<h1>{data.collection.name}</h1>
	<form method="get" action="{base}/items" role="search" class="row">
		<label for="dash-q" class="visually-hidden">{m.search_label()}</label>
		<input id="dash-q" name="q" type="search" placeholder={m.search_placeholder()} style="flex:1" />
		<button type="submit">{m.search_submit()}</button>
	</form>
	{#if data.canWrite}
		<div class="actions">
			<a class="btn primary" href="{base}/items/new">{m.item_add()}</a>
			<a class="btn" href="{base}/locations/new">{m.location_add()}</a>
		</div>
	{/if}

	{#if d.groups.length}
		<section aria-labelledby="h-groups" data-testid="dash-groups">
			<h2 id="h-groups" class="visually-hidden">{m.groups_title()}</h2>
			<div class="tiles">
				{#each d.groups as g (g.id)}
					<GroupTile
						href="{base}/groups/{g.id}"
						name={g.name}
						total={g.total}
						target={g.target}
						progress={g.progress}
						days={g.days_of_supply}
					/>
				{/each}
			</div>
		</section>
	{/if}

	{#if empty}<p class="empty" data-testid="all-clear">{m.dash_all_clear()}</p>{/if}

	{#if d.overdue.length}
		<section aria-labelledby="h-overdue" data-testid="dash-overdue">
			<h2 id="h-overdue">
				{m.dash_overdue()} <span class="badge overdue">{d.overdue.length}</span>
			</h2>
			<ul class="list">
				{#each d.overdue as r (r.point_id)}
					<li>
						<a class="rowlink" href="{base}/items/{r.item_id}/points/{r.point_id}">
							<span>{r.item_name} · {r.point_name}</span><span class="badge overdue">
								{fmtDate(r.next_due)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if d.dueSoon.length}
		<section aria-labelledby="h-soon" data-testid="dash-due-soon">
			<h2 id="h-soon">{m.dash_due_soon({ days: d.soonDays })}</h2>
			<ul class="list">
				{#each d.dueSoon as r (r.point_id)}
					<li>
						<a class="rowlink" href="{base}/items/{r.item_id}/points/{r.point_id}">
							<span>{r.item_name} · {r.point_name}</span>
							<span class="badge due">
								{r.state === 'due' ? m.due_today() : fmtDate(r.next_due)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if d.kits.length}
		<section aria-labelledby="h-kits" data-testid="dash-kits">
			<h2 id="h-kits">{m.dash_kits()}</h2>
			<ul class="list">
				{#each d.kits as k (k.id)}
					<li>
						<a class="rowlink" href="{base}/items/{k.id}">
							<span>{k.name}</span><span class="badge {kitStateClass(k.status)}">
								{kitStateText(k.status)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if d.expiring.length}
		<section aria-labelledby="h-exp" data-testid="dash-expiring">
			<h2 id="h-exp">{m.dash_expiring({ days: d.soonDays })}</h2>
			<ul class="list">
				{#each d.expiring as b (b.batch_id)}
					<li>
						<a class="rowlink" href="{base}/items/{b.item_id}">
							<span>{b.item_name} · {fmtNumber(b.quantity)} {b.unit}</span>
							<span class="badge {b.expired ? 'expired' : 'due'}">
								{b.expired
									? m.batch_expired({ date: fmtDate(b.effective_expiry) })
									: fmtDate(b.effective_expiry)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if d.rotateSoon.length}
		<section aria-labelledby="h-rot" data-testid="dash-rotate">
			<h2 id="h-rot">{m.dash_rotate_soon()}</h2>
			<ul class="list">
				{#each d.rotateSoon as b (b.batch_id)}
					<li>
						<a class="rowlink" href="{base}/items/{b.item_id}/use?reason=rotation">
							<span>{b.item_name} · {fmtNumber(b.quantity)} {b.unit}</span><span class="badge">
								{fmtDate(b.effective_expiry)}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if d.restock.length}
		<section aria-labelledby="h-restock" data-testid="dash-restock">
			<h2 id="h-restock">{m.dash_restock()}</h2>
			<ul class="list">
				{#each d.restock as i (i.id)}
					<li>
						<a class="rowlink" href="{base}/items/{i.id}">
							<span>{i.name}</span>
							<span class="small muted">
								{i.reason === 'below_min'
									? m.restock_below_min({
											qty: fmtNumber(i.qty),
											min: fmtNumber(i.min_quantity),
											unit: i.unit
										})
									: (i.note ?? m.badge_restock())}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if d.needsFirstTest.length}
		<section aria-labelledby="h-first" data-testid="dash-first-test">
			<h2 id="h-first">{m.badge_needs_first_test()}</h2>
			<ul class="list">
				{#each d.needsFirstTest as i (i.id)}<li>
						<a class="rowlink" href="{base}/items/{i.id}">{i.name}</a>
					</li>{/each}
			</ul>
		</section>
	{/if}
</main>
