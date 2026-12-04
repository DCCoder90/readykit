<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import OfflineStatus from '#lib/components/OfflineStatus.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
</script>

<svelte:head><title>{m.nav_more()} · {data.collection.name}</title></svelte:head>

<main class="page">
	<h1>{m.nav_more()}</h1>
	<h2>{m.more_collection({ name: data.collection.name })}</h2>
	<ul class="list">
		<li><a class="rowlink" href="{base}/groups">{m.groups_title()}</a></li>
		<li><a class="rowlink" href="{base}/templates">{m.templates_title()}</a></li>
		<li><a class="rowlink" href="{base}/taxonomy">{m.taxonomy_title()}</a></li>
		<li><a class="rowlink" href="{base}/labels">{m.labels_title()}</a></li>
		<li><a class="rowlink" href="{base}/history">{m.history_title()}</a></li>
		<li><a class="rowlink" href="{base}/trash">{m.trash_title()}</a></li>
		{#if data.role === 'owner'}<li>
				<a class="rowlink" href="{base}/settings">{m.collection_settings()}</a>
			</li>{/if}
		<li><a class="rowlink" href="/collections/new">{m.collection_new_title()}</a></li>
	</ul>
	<h2>{m.more_account({ name: data.user.name })}</h2>
	<ul class="list">
		<li><a class="rowlink" href="/settings">{m.user_settings()}</a></li>
		<li><a class="rowlink" href="/settings/appearance">{m.appearance_title()}</a></li>
		{#if data.user.is_instance_admin}<li>
				<a class="rowlink" href="/admin">{m.admin_title()}</a>
			</li>{/if}
	</ul>
	<OfflineStatus />
	<form method="post" action="/logout" class="actions">
		<button type="submit">{m.logout()}</button>
	</form>
</main>
