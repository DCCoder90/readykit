<script lang="ts">
	import TopBar from '#lib/components/TopBar.svelte';
	import BottomNav from '#lib/components/BottomNav.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
</script>

<TopBar collectionId={data.collection.id} collections={data.collections} />
{@render children()}
<BottomNav collectionId={data.collection.id} />
