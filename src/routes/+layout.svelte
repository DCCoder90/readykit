<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import { m } from '#lib/paraglide/messages.js';
	import { onMount } from 'svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	// Marks the page as interactive (hydrated); end-to-end tests wait for it.
	onMount(() => {
		document.documentElement.dataset.ready = '1';
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{m.app_name()}</title>
</svelte:head>

{@render children()}
