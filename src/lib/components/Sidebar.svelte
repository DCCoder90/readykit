<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import {
		applyNavPrefs,
		isHidden,
		navHref,
		orderedSections,
		type NavContext,
		type NavSection
	} from '#lib/nav.ts';
	import type { Prefs } from '#lib/prefs.ts';
	import type { ShellView } from '#lib/views.ts';

	let {
		ctx,
		nav,
		current,
		views = [],
		currentView = null,
		userName
	}: {
		ctx: NavContext;
		nav: Prefs['nav'];
		current: string | null;
		/** saved views of the current collection */
		views?: ShellView[];
		/** id of the view matching the current items list */
		currentView?: string | null;
		userName: string;
	} = $props();

	const SECTION_LABELS: Record<NavSection, () => string> = {
		inventory: m.nav_section_inventory,
		plan: m.nav_section_plan,
		organize: m.nav_section_organize,
		account: m.nav_section_account
	};
	const model = $derived(applyNavPrefs(ctx, nav));
	const anyHidden = $derived(
		orderedSections(ctx, nav).some((s) => s.items.some((i) => isHidden(i, nav)))
	);
	const home = $derived(ctx.collectionId ? `/c/${ctx.collectionId}` : '/');
</script>

<!-- Desktop navigation (≥768px). Below that it is display:none and the bottom nav takes over. -->
<aside class="sidebar">
	<a class="sb-brand" href={home}>
		<span class="sb-mark"><Icon name="brand" size={18} /></span>
		<span>{m.app_name()}</span>
	</a>
	<nav class="sb-nav" aria-label={m.nav_main()}>
		{#if model.pinned.length}
			<div class="sb-group">
				<p class="sb-title" id="sb-pinned">{m.nav_pinned()}</p>
				<ul aria-labelledby="sb-pinned">
					{#each model.pinned as i (i.id)}
						<li>
							<a href={navHref(i, ctx)} aria-current={current === i.id ? 'page' : undefined}>
								<Icon name={i.icon} size={18} /><span>{m[i.label]()}</span>
							</a>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
		{#if views.length}
			<div class="sb-group">
				<p class="sb-title" id="sb-views">{m.views_heading()}</p>
				<ul aria-labelledby="sb-views" data-testid="sb-views">
					{#each views as v (v.id)}
						<li>
							<a href={v.href} aria-current={currentView === v.id ? 'page' : undefined}>
								<Icon name="view" size={18} /><span class="sb-view">{v.name}</span>
							</a>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
		{#each model.sections as s (s.id)}
			<div class="sb-group">
				<p class="sb-title" id="sb-{s.id}">{SECTION_LABELS[s.id]()}</p>
				<ul aria-labelledby="sb-{s.id}">
					{#each s.items as i (i.id)}
						<li>
							<a href={navHref(i, ctx)} aria-current={current === i.id ? 'page' : undefined}>
								<Icon name={i.icon} size={18} /><span>{m[i.label]()}</span>
							</a>
						</li>
					{/each}
					{#if s.id === 'account' && anyHidden && ctx.collectionId}
						<li>
							<a href="/c/{ctx.collectionId}/more">
								<Icon name="more" size={18} /><span>{m.nav_more()}</span>
							</a>
						</li>
					{/if}
				</ul>
			</div>
		{/each}
	</nav>
	<form class="sb-foot" method="post" action="/logout">
		<span class="sb-user">{userName}</span>
		<button type="submit" class="sb-out">
			<Icon name="logout" size={16} /><span>{m.logout()}</span>
		</button>
	</form>
</aside>

<style>
	.sidebar {
		display: none;
	}
	@media (min-width: 768px) {
		.sidebar {
			position: sticky;
			top: 0;
			display: flex;
			flex-direction: column;
			height: 100dvh;
			overflow-y: auto;
			background: var(--surface);
			border-right: 1px solid var(--border);
			padding: 0.9rem 0.75rem 0.75rem;
		}
	}
	.sb-brand {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.25rem 0.5rem 1rem;
		font-weight: 750;
		font-size: 1.1rem;
		letter-spacing: -0.01em;
		color: var(--text);
		text-decoration: none;
	}
	.sb-mark {
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border-radius: 9px;
		background: var(--accent);
		color: var(--accent-text);
		box-shadow: 0 1px 0 rgb(0 0 0 / 0.08);
	}
	.sb-nav {
		flex: 1;
	}
	.sb-group + .sb-group {
		margin-top: 1rem;
	}
	.sb-title {
		margin: 0 0 0.3rem;
		padding: 0 0.6rem;
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 1px;
	}
	.sb-nav a {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.65rem;
		min-height: calc(var(--control-h) - 8px);
		padding: 0.35rem 0.6rem;
		border-radius: 8px;
		color: var(--text);
		text-decoration: none;
		font-size: 0.92rem;
	}
	.sb-nav a :global(.icon) {
		color: var(--muted);
		flex: none;
	}
	.sb-nav a:hover {
		background: var(--surface-2);
	}
	.sb-nav a[aria-current='page'] {
		background: color-mix(in srgb, var(--accent) 13%, transparent);
		color: var(--accent);
		font-weight: 650;
	}
	.sb-nav a[aria-current='page'] :global(.icon) {
		color: var(--accent);
	}
	.sb-nav a[aria-current='page']::before {
		content: '';
		position: absolute;
		left: -0.75rem;
		top: 0.4rem;
		bottom: 0.4rem;
		width: 3px;
		border-radius: 0 3px 3px 0;
		background: var(--accent);
	}
	.sb-view {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sb-foot {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: 1rem;
		padding: 0.75rem 0.25rem 0 0.6rem;
		border-top: 1px solid var(--border);
	}
	.sb-user {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.sb-out {
		min-height: 32px;
		padding: 0.25rem 0.6rem;
		font-size: 0.8rem;
		font-weight: 600;
		border-color: transparent;
		background: transparent;
		color: var(--muted);
	}
	.sb-out:hover {
		background: var(--surface-2);
		color: var(--text);
	}
</style>
