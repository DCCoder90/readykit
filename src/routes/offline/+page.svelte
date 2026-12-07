<script lang="ts">
	import { onMount } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { applyHtmlAttrs, htmlAttrs, mirroredPrefs } from '#lib/prefs.ts';
	import { fmtBytes, fmtDate, fmtDateTime, fmtNumber, fmtPercent } from '#lib/format.ts';
	import { intervalText, kitStateClass, kitStateText, reasonText } from '#lib/labels.ts';
	import Checklist from '#lib/components/Checklist.svelte';
	import DueBadge from '#lib/components/DueBadge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons.ts';
	import type { Snapshot, SnapshotCollection } from '#lib/snapshot.ts';
	import type { OfflineStatus } from '#lib/offline/client.ts';
	import {
		contentsOf,
		itemPlace,
		locationPath,
		overview,
		parseRoute,
		searchItems,
		type OfflineRoute
	} from '#lib/offline/model.ts';

	let snapshot = $state<Snapshot | null>(null);
	let status = $state<OfflineStatus | null>(null);
	let loaded = $state(false);
	let hash = $state('');
	let query = $state('');

	const route: OfflineRoute = $derived(parseRoute(hash));
	const retryPath = $derived(hash.replace(/^#/, '') || '/');
	const col: SnapshotCollection | undefined = $derived.by(() => {
		if (!snapshot) return undefined;
		if ('cid' in route) return snapshot.collections.find((c) => c.id === route.cid);
		if (route.view === 'label')
			return snapshot.collections.find((c) => c.locations.some((l) => l.label_slug === route.slug));
		return snapshot.collections.length === 1 ? snapshot.collections[0] : undefined;
	});
	const view = $derived.by(() => {
		if (route.view === 'label') {
			const loc = col?.locations.find((l) => l.label_slug === route.slug);
			return loc ? { view: 'location' as const, id: loc.id } : { view: 'collection' as const };
		}
		if (route.view === 'home') return { view: col ? ('collection' as const) : ('home' as const) };
		return route;
	});
	const today = $derived(col ? overview(col).today : '');
	const base = $derived(col ? `#/c/${col.id}` : '#/');
	/** One navigation: a sidebar from 768px, a bottom bar below (like the app shell's two navs). */
	const navLinks = $derived.by(() => {
		if (!snapshot || !col || view.view === 'home') return [];
		const links: { href: string; label: string; icon: IconName; views: string[] }[] = [];
		if (snapshot.collections.length > 1)
			links.push({ href: '#/', label: m.offline_collections(), icon: 'collection', views: [] });
		links.push(
			{ href: base, label: col.name, icon: 'home', views: ['collection'] },
			{
				href: `${base}/locations`,
				label: m.nav_locations(),
				icon: 'locations',
				views: ['locations', 'location']
			},
			{ href: `${base}/items`, label: m.nav_items(), icon: 'items', views: ['items', 'item'] },
			{ href: `${base}/groups`, label: m.groups_title(), icon: 'groups', views: ['groups'] },
			{ href: `${base}/shopping`, label: m.nav_shopping(), icon: 'shopping', views: ['shopping'] }
		);
		return links;
	});

	onMount(() => {
		// the static shell is prerendered with default attributes; use the last signed-in user's prefs
		applyHtmlAttrs(document.documentElement, htmlAttrs(mirroredPrefs()));
		const sync = () => {
			hash = location.hash;
			const r = parseRoute(location.hash);
			query = r.view === 'items' ? r.q : '';
			scrollTo(0, 0);
		};
		sync();
		addEventListener('hashchange', sync);
		void (async () => {
			const client = await import('#lib/offline/client.ts');
			snapshot = await client.loadSnapshot();
			loaded = true;
			status = await client.offlineStatus();
		})();
		return () => removeEventListener('hashchange', sync);
	});

	const itemName = (id: string) => col?.items.find((i) => i.id === id)?.name ?? '';
	const search = (e: SubmitEvent) => {
		e.preventDefault();
		location.hash = `/c/${col?.id ?? ''}/items?q=${encodeURIComponent(query)}`;
	};
</script>

<svelte:head><title>{m.offline_title()} · {m.app_name()}</title></svelte:head>

<div class="offline-banner" role="status" data-testid="offline-banner">
	{m.offline_banner()}
	{#if snapshot}<span data-testid="snapshot-age">
			{m.offline_as_of({ when: fmtDateTime(snapshot.generated_at) })}
		</span>{/if}
	<a href={retryPath} data-sveltekit-reload>{m.offline_retry()}</a>
</div>

<div class="off-shell" class:with-nav={navLinks.length > 0}>
	{#if navLinks.length}
		<nav class="off-nav" aria-label={m.nav_main()}>
			<span class="off-brand">
				<span class="off-mark"><Icon name="brand" size={18} /></span>
				<span>{m.app_name()}</span>
			</span>
			<ul>
				{#each navLinks as l (l.href)}
					<li>
						<a href={l.href} aria-current={l.views.includes(view.view) ? 'page' : undefined}>
							<Icon name={l.icon} size={20} /><span class="off-label">{l.label}</span>
						</a>
					</li>
				{/each}
			</ul>
		</nav>
	{/if}
	<main class="page" data-testid="offline-view">
		{#if !loaded}
			<p class="muted">{m.loading()}</p>
		{:else if !snapshot}
			<h1>{m.offline_title()}</h1>
			<p class="empty">{m.offline_no_snapshot()}</p>
		{:else if view.view === 'home' || !col}
			<h1>{m.offline_title()}</h1>
			<ul class="list">
				{#each snapshot.collections as c (c.id)}
					<li><a class="rowlink" href="#/c/{c.id}">{c.name}</a></li>
				{/each}
			</ul>
		{:else}
			<form class="row" role="search" onsubmit={search}>
				<label for="off-q" class="visually-hidden">{m.search_label()}</label>
				<input
					id="off-q"
					type="search"
					bind:value={query}
					placeholder={m.search_placeholder()}
					style="flex:1"
				/>
				<button type="submit">{m.search_submit()}</button>
			</form>

			{#if view.view === 'collection'}
				{@const o = overview(col)}
				<h1>{col.name}</h1>
				{#if col.groups.some((g) => g.pinned)}
					<div class="tiles">
						{#each col.groups.filter((g) => g.pinned) as g (g.id)}
							<div class="card">
								<div>{g.name}</div>
								<strong>{fmtNumber(g.total.amount)} {g.total.unit}</strong>
							</div>
						{/each}
					</div>
				{/if}
				{#each [{ list: o.overdue, title: m.dash_overdue() }, { list: o.dueSoon, title: m.dash_due_soon( { days: col.soon_days } ) }] as sec (sec.title)}
					{#if sec.list.length}
						<h2>{sec.title}</h2>
						<ul class="list">
							{#each sec.list as p (p.id)}
								<li>
									<a class="rowlink" href="{base}/items/{p.item_id}">
										<span>{itemName(p.item_id)} · {p.name}</span><DueBadge
											nextDue={p.next_due}
											{today}
											soonDays={col.soon_days}
										/>
									</a>
								</li>
							{/each}
						</ul>
					{/if}
				{/each}
				{#if o.expiring.length}
					<h2>{m.dash_expiring({ days: col.soon_days })}</h2>
					<ul class="list">
						{#each o.expiring as b (b.id)}
							<li>
								<a class="rowlink" href="{base}/items/{b.item_id}">
									<span>{itemName(b.item_id)} · {fmtNumber(b.quantity)}</span><span class="badge">
										{fmtDate(b.effective_expiry)}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				{/if}
				{#if o.kits.length}
					<h2>{m.dash_kits()}</h2>
					<ul class="list">
						{#each o.kits as k (k.item_id)}
							<li>
								<a class="rowlink" href="{base}/items/{k.item_id}">
									<span>{itemName(k.item_id)}</span><span class="badge {kitStateClass(k.status)}">
										{kitStateText(k.status)}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				{/if}
				{#if o.restock.length}
					<h2>{m.dash_restock()}</h2>
					<ul class="list">
						{#each o.restock as i (i.id)}
							<li><a class="rowlink" href="{base}/items/{i.id}">{i.name}</a></li>
						{/each}
					</ul>
				{/if}
			{:else if view.view === 'locations'}
				<h1>{m.nav_locations()}</h1>
				<ul class="list">
					{#each col.locations as l (l.id)}
						<li>
							<a class="rowlink" href="{base}/locations/{l.id}">
								{locationPath(col, l.id).join(' › ')}
							</a>
						</li>
					{/each}
				</ul>
			{:else if view.view === 'location'}
				{@const loc = col.locations.find((l) => l.id === view.id)}
				{#if loc}
					<p class="small muted">{locationPath(col, loc.parent_id).join(' › ')}</p>
					<h1>{loc.name}</h1>
					{#if loc.description}<p>{loc.description}</p>{/if}
					{@const children = col.locations.filter((l) => l.parent_id === loc.id)}
					{#if children.length}
						<h2>{m.location_sublocations()}</h2>
						<ul class="list">
							{#each children as c (c.id)}<li>
									<a class="rowlink" href="{base}/locations/{c.id}">{c.name}</a>
								</li>{/each}
						</ul>
					{/if}
					<h2>{m.location_contents()}</h2>
					<ul class="list" data-testid="offline-contents">
						{#each col.items.filter((i) => i.location_id === loc.id) as i (i.id)}
							<li>
								<a class="rowlink" href="{base}/items/{i.id}">
									<span>{i.name}</span><span class="num">{fmtNumber(i.qty)} {i.unit}</span>
								</a>
							</li>
						{:else}
							<li class="empty">{m.location_empty()}</li>
						{/each}
					</ul>
				{:else}
					<p class="empty">{m.offline_not_in_snapshot()}</p>
				{/if}
			{:else if view.view === 'items'}
				<h1>{m.nav_items()}</h1>
				<ul class="list" data-testid="offline-results">
					{#each searchItems(col, view.q) as i (i.id)}
						<li>
							<a class="rowlink" href="{base}/items/{i.id}">
								<span>
									{i.name}<span class="small muted block">{itemPlace(col, i).join(' › ')}</span>
								</span><span class="num">{fmtNumber(i.qty)} {i.unit}</span>
							</a>
						</li>
					{:else}
						<li class="empty">{m.search_no_results()}</li>
					{/each}
				</ul>
			{:else if view.view === 'item'}
				{@const item = col.items.find((i) => i.id === view.id)}
				{#if item}
					<p class="small muted">{itemPlace(col, item).join(' › ')}</p>
					<h1>{item.name}</h1>
					<div class="card stack">
						<div class="row spread">
							<span class="muted">{m.field_quantity()}</span>
							<strong data-testid="offline-qty">{fmtNumber(item.qty, 3)} {item.unit}</strong>
						</div>
						{#if item.total}
							<div class="row spread">
								<span class="muted">{m.item_total_amount()}</span><strong>
									{fmtNumber(item.total.amount)}
									{item.total.unit}
								</strong>
							</div>
						{/if}
						{#if item.category || item.tags.length}
							<div class="small muted">
								{[item.category, ...item.tags].filter(Boolean).join(' · ')}
							</div>
						{/if}
					</div>
					{#if item.purpose}<p>{item.purpose}</p>{/if}
					{#if item.notes}<p class="notes">{item.notes}</p>{/if}

					{@const kit = col.kits.find((k) => k.item_id === item.id)}
					{#if kit}
						<section class="card stack" aria-labelledby="off-kit">
							<h2 id="off-kit">
								{m.kit_status_title()}
								<span class="badge {kitStateClass(kit.status)}">{kitStateText(kit.status)}</span>
							</h2>
							{#if kit.lines.length}
								<ul class="list" data-testid="offline-kit-lines">
									{#each kit.lines as l, n (n)}
										<li class="row spread">
											<span><span aria-hidden="true">{l.met ? '✓' : '✗'}</span> {l.label}</span>
											<span class="badge {l.met ? 'ok' : 'incomplete'}">
												{m.kit_line_count({
													have: fmtNumber(l.have),
													required: fmtNumber(l.required)
												})}
											</span>
										</li>
									{/each}
								</ul>
							{/if}
							{#if kit.short?.length}
								<h3>{m.kit_short_title({ count: kit.short.length })}</h3>
								<ul class="list" data-testid="offline-kit-short">
									{#each kit.short as s, n (n)}
										<li class="row spread">
											<span>{s.name}</span>
											<span class="badge incomplete">
												{m.kit_short_count({ have: fmtNumber(s.have), min: fmtNumber(s.min) })}
											</span>
										</li>
									{/each}
								</ul>
							{/if}
							<h3>{m.kit_contents()}</h3>
							<ul class="list">
								{#each contentsOf(col, item.id) as c (c.id)}
									<li>
										<a class="rowlink" href="{base}/items/{c.id}">
											<span>{c.name}</span><span class="num">{fmtNumber(c.qty)} {c.unit}</span>
										</a>
									</li>
								{/each}
							</ul>
						</section>
					{/if}

					{@const batches = col.batches.filter((b) => b.item_id === item.id)}
					{#if batches.length}
						<h2>{m.batches_title()}</h2>
						<ul class="list" data-testid="offline-batches">
							{#each batches as b (b.id)}
								<li class="row spread">
									<span>
										{fmtNumber(b.quantity, 3)}
										{item.unit}{#if b.vendor}
											· {b.vendor}{/if}
									</span>
									<span class="small">
										{b.effective_expiry
											? m.batch_expires({ date: fmtDate(b.effective_expiry) })
											: m.batch_no_expiry()}
									</span>
								</li>
							{/each}
						</ul>
					{/if}

					{@const points = col.points.filter((p) => p.item_id === item.id)}
					{#if points.length}
						<h2>{m.points_title()}</h2>
						{#each points as p (p.id)}
							<section class="card stack" data-testid="offline-point">
								<div class="row spread">
									<strong>{p.name}</strong>
									<DueBadge nextDue={p.next_due} {today} soonDays={col.soon_days} />
								</div>
								<span class="small muted">{intervalText(p.interval_value, p.interval_unit)}</span>
								<Checklist source={p.checklist} idPrefix="off-{p.id}" />
							</section>
						{/each}
					{/if}

					{@const files = col.attachments.filter((a) => a.owner_id === item.id)}
					{#if files.length}
						<h2>{m.offline_files()}</h2>
						<ul class="list" data-testid="offline-files">
							{#each files as a (a.id)}
								<li class="row spread">
									<a href={a.url} target="_blank" rel="noopener" data-sveltekit-reload>
										{a.filename}
									</a>
									<span class="small muted">{fmtBytes(a.size)}</span>
								</li>
							{/each}
						</ul>
					{/if}
				{:else}
					<p class="empty">{m.offline_not_in_snapshot()}</p>
				{/if}
			{:else if view.view === 'groups'}
				<h1>{m.groups_title()}</h1>
				{#each col.groups as g (g.id)}
					<section class="card stack">
						<div class="row spread">
							<strong>{g.name}</strong><strong>{fmtNumber(g.total.amount)} {g.total.unit}</strong>
						</div>
						{#if g.target && g.progress !== null}
							<span class="small">
								{m.group_of_target({
									percent: fmtPercent(g.progress),
									target: `${fmtNumber(g.target.amount)} ${g.target.unit}`
								})}
							</span>
						{/if}
						{#if g.days_of_supply !== null}
							<span class="small">
								{m.group_days_of_supply({
									days: fmtNumber(Math.floor(g.days_of_supply * 10) / 10)
								})}
							</span>
						{/if}
					</section>
				{:else}
					<p class="empty">{m.groups_empty()}</p>
				{/each}
			{:else if view.view === 'shopping'}
				<h1>{m.shopping_title()}</h1>
				<ul class="list">
					{#each col.shopping as r (r.id)}
						<li class="row spread">
							<span>
								{r.text}{#if r.quantity !== null}
									× {fmtNumber(r.quantity)} {r.unit ?? ''}{/if}
							</span>
							{#if r.reason}<span class="small muted">{reasonText(r.reason)}</span>{/if}
						</li>
					{:else}
						<li class="empty">{m.shopping_empty()}</li>
					{/each}
				</ul>
			{/if}
		{/if}

		{#if status}
			<p class="small muted" data-testid="offline-storage">
				{m.offline_storage({ files: status.files, size: fmtBytes(status.file_bytes) })}
				{#if status.usage !== null && status.quota}
					· {m.offline_storage_used({
						used: fmtBytes(status.usage),
						quota: fmtBytes(status.quota)
					})}{/if}
			</p>
		{/if}
	</main>
</div>

<style>
	/* Mirrors Sidebar.svelte / BottomNav (app.css): the static page cannot use AppShell itself. */
	.off-nav ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.off-nav a {
		text-decoration: none;
		color: var(--muted);
	}
	.off-nav a[aria-current='page'] {
		color: var(--accent);
		font-weight: 650;
	}
	.off-label {
		min-width: 0;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.off-brand {
		display: none;
	}
	@media (max-width: 767.98px) {
		.off-nav {
			position: fixed;
			bottom: 0;
			left: 0;
			right: 0;
			z-index: 10;
			background: color-mix(in srgb, var(--surface) 94%, transparent);
			backdrop-filter: blur(8px);
			border-top: 1px solid var(--border);
			padding: 0.2rem 0 calc(0.2rem + env(safe-area-inset-bottom));
		}
		.off-nav ul {
			display: flex;
		}
		.off-nav li {
			flex: 1;
			min-width: 0;
		}
		.off-nav a {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 0.15rem;
			min-height: 52px;
			padding: 0.35rem 0.25rem;
			font-size: 0.72rem;
			font-weight: 500;
		}
		.off-nav a[aria-current='page'] {
			font-weight: 700;
		}
	}
	@media (min-width: 768px) {
		.off-shell.with-nav {
			display: grid;
			grid-template-columns: 15.5rem minmax(0, 1fr);
			align-items: start;
		}
		.off-shell .page {
			padding: 1.5rem 1.5rem 3rem;
		}
		.off-nav {
			position: sticky;
			top: 2.6rem;
			min-height: calc(100dvh - 2.6rem);
			background: var(--surface);
			border-right: 1px solid var(--border);
			padding: 0.9rem 0.75rem 0.75rem;
		}
		.off-brand {
			display: flex;
			align-items: center;
			gap: 0.6rem;
			padding: 0.25rem 0.5rem 1rem;
			font-weight: 750;
			font-size: 1.1rem;
			letter-spacing: -0.01em;
		}
		.off-mark {
			display: grid;
			place-items: center;
			width: 2rem;
			height: 2rem;
			border-radius: 9px;
			background: var(--accent);
			color: var(--accent-text);
		}
		.off-nav ul {
			display: grid;
			gap: 1px;
		}
		.off-nav a {
			display: flex;
			align-items: center;
			gap: 0.65rem;
			min-height: calc(var(--control-h) - 8px);
			padding: 0.35rem 0.6rem;
			border-radius: 8px;
			color: var(--text);
			font-size: 0.92rem;
		}
		.off-nav a :global(.icon) {
			color: var(--muted);
			flex: none;
		}
		.off-nav a:hover {
			background: var(--surface-2);
		}
		.off-nav a[aria-current='page'] {
			background: color-mix(in srgb, var(--accent) 13%, transparent);
			color: var(--accent);
		}
		.off-nav a[aria-current='page'] :global(.icon) {
			color: var(--accent);
		}
	}
	.block {
		display: block;
	}
	.notes {
		white-space: pre-wrap;
	}
</style>
