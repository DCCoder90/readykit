<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import type { IconName } from '#lib/icons.ts';

	let { collectionId }: { collectionId: string } = $props();
	const base = $derived(`/c/${collectionId}`);
	const links = $derived<{ href: string; label: string; icon: IconName; exact?: boolean }[]>([
		{ href: base, label: m.nav_home(), icon: 'home', exact: true },
		{ href: `${base}/locations`, label: m.nav_locations(), icon: 'locations' },
		{ href: `${base}/items`, label: m.nav_items(), icon: 'items' },
		{ href: `${base}/shopping`, label: m.nav_shopping(), icon: 'shopping' },
		{ href: `${base}/more`, label: m.nav_more(), icon: 'more' }
	]);
	const current = (href: string, exact?: boolean) =>
		exact ? page.url.pathname === href : page.url.pathname.startsWith(href);
</script>

<!-- Phone navigation (<768px). From 768px it is display:none and the sidebar takes over. -->
<nav class="bottomnav" aria-label={m.nav_main()}>
	{#each links as l (l.href)}
		<a href={l.href} aria-current={current(l.href, l.exact) ? 'page' : undefined}>
			<Icon name={l.icon} size={22} /><span>{l.label}</span>
		</a>
	{/each}
</nav>
