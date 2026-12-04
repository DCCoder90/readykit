<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import OfflineStatus from '#lib/components/OfflineStatus.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { navHref, orderedSections, type NavContext } from '#lib/nav.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const ctx = $derived<NavContext>({
		collectionId: data.collection.id,
		role: data.role,
		isAdmin: data.user.is_instance_admin
	});
	// every page, hidden ones included (hiding only affects the sidebar); the tabs are not repeated
	const all = $derived(orderedSections(ctx, data.user.prefs.nav).flatMap((s) => s.items));
	const collectionPages = $derived(all.filter((i) => i.scope === 'collection' && !i.tab));
	const accountPages = $derived(all.filter((i) => i.scope === 'global'));
</script>

<svelte:head><title>{m.nav_more()} · {data.collection.name}</title></svelte:head>

<main class="page">
	<h1>{m.nav_more()}</h1>
	<h2>{m.more_collection({ name: data.collection.name })}</h2>
	<ul class="list">
		{#each collectionPages as i (i.id)}
			<li>
				<a class="rowlink" href={navHref(i, ctx)}>
					<span class="more-link"><Icon name={i.icon} />{m[i.label]()}</span>
				</a>
			</li>
		{/each}
		<li>
			<a class="rowlink" href="/collections/new">
				<span class="more-link"><Icon name="newCollection" />{m.collection_new_title()}</span>
			</a>
		</li>
	</ul>
	<h2>{m.more_account({ name: data.user.name })}</h2>
	<ul class="list">
		{#each accountPages as i (i.id)}
			<li>
				<a class="rowlink" href={navHref(i, ctx)}>
					<span class="more-link"><Icon name={i.icon} />{m[i.label]()}</span>
				</a>
			</li>
		{/each}
	</ul>
	<OfflineStatus />
	<form method="post" action="/logout" class="actions">
		<button type="submit">{m.logout()}</button>
	</form>
</main>

<style>
	.more-link {
		display: inline-flex;
		align-items: center;
		gap: 0.75rem;
	}
	.more-link :global(.icon) {
		color: var(--muted);
	}
</style>
