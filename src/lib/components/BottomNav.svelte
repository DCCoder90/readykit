<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';

	let { collectionId }: { collectionId: string } = $props();
	const base = $derived(`/c/${collectionId}`);
	const links = $derived([
		{ href: base, label: m.nav_home(), exact: true },
		{ href: `${base}/locations`, label: m.nav_locations() },
		{ href: `${base}/items`, label: m.nav_items() },
		{ href: `${base}/shopping`, label: m.nav_shopping() },
		{ href: `${base}/more`, label: m.nav_more() }
	]);
	const current = (href: string, exact?: boolean) =>
		exact ? page.url.pathname === href : page.url.pathname.startsWith(href);
</script>

<nav class="bottomnav" aria-label={m.nav_main()}>
	{#each links as l (l.href)}
		<a href={l.href} aria-current={current(l.href, l.exact) ? 'page' : undefined}>{l.label}</a>
	{/each}
</nav>
