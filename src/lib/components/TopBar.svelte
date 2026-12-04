<script lang="ts">
	import { goto } from '$app/navigation';
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import type { Theme } from '#lib/prefs.ts';

	let {
		collectionId,
		collections,
		canWrite,
		theme
	}: {
		collectionId: string | null;
		collections: { id: string; name: string }[];
		canWrite: boolean;
		theme: Theme;
	} = $props();

	// without JavaScript the toggle flips the saved pref ("system" counts as light)
	const fallbackTheme = $derived(theme === 'dark' ? 'light' : 'dark');
	/** The theme on screen now (a "system" pref resolved through the OS setting). */
	function shownTheme(): 'light' | 'dark' {
		const t = document.documentElement.dataset.theme ?? theme;
		if (t === 'light' || t === 'dark') return t;
		return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
	}
</script>

<header class="topbar">
	<a class="brand only-mobile" href={collectionId ? `/c/${collectionId}` : '/'}>
		<span class="mark"><Icon name="brand" size={16} /></span>{m.app_name()}
	</a>
	{#if collectionId}
		<label class="visually-hidden" for="collection-switcher">{m.collection_switch()}</label>
		<select
			id="collection-switcher"
			class="switcher"
			value={collectionId}
			onchange={(e) => goto(`/c/${e.currentTarget.value}`)}
		>
			{#each collections as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
		</select>
		<!-- opens the command palette (CommandPalette.svelte); without JavaScript, the items list -->
		<a
			class="finder only-desktop"
			href="/c/{collectionId}/items"
			aria-label={m.palette_open()}
			aria-keyshortcuts="Control+K"
			data-palette-trigger
		>
			<Icon name="search" size={17} />
			<span class="finder-text">{m.palette_open()}</span>
			<kbd>{m.palette_shortcut()}</kbd>
		</a>
	{/if}
	<span class="spacer"></span>
	{#if collectionId}
		<a class="btn tb-btn" href="/c/{collectionId}/scan">
			<Icon name="scan" size={18} /><span class="label-wide">{m.nav_scan()}</span>
		</a>
		<a
			class="btn tb-btn only-mobile"
			href="/c/{collectionId}/items"
			aria-label={m.nav_search()}
			data-palette-trigger
		>
			<Icon name="search" size={18} />
		</a>
		{#if canWrite}
			<a class="btn primary tb-btn only-desktop" href="/c/{collectionId}/items/new">
				<Icon name="plus" size={18} /><span>{m.item_new()}</span>
			</a>
		{/if}
	{/if}
	<form
		class="only-desktop"
		method="post"
		action="/settings/appearance?/theme"
		use:enhance={({ formData }) => {
			const next = shownTheme() === 'dark' ? 'light' : 'dark';
			formData.set('theme', next);
			document.documentElement.dataset.theme = next;
			return ({ update }) => update({ reset: false });
		}}
	>
		<input type="hidden" name="theme" value={fallbackTheme} />
		<button type="submit" class="tb-btn icon-only" aria-label={m.theme_toggle()}>
			<span class="when-light"><Icon name="moon" size={18} /></span>
			<span class="when-dark"><Icon name="sun" size={18} /></span>
		</button>
	</form>
</header>

<style>
	.topbar {
		position: sticky;
		top: 0;
		z-index: 10;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 3.5rem;
		padding: 0.5rem var(--space);
		background: color-mix(in srgb, var(--surface) 92%, transparent);
		backdrop-filter: blur(8px);
		border-bottom: 1px solid var(--border);
	}
	.brand {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		font-weight: 750;
		text-decoration: none;
		color: var(--text);
	}
	.mark {
		display: grid;
		place-items: center;
		width: 1.6rem;
		height: 1.6rem;
		border-radius: 7px;
		background: var(--accent);
		color: var(--accent-text);
	}
	.spacer {
		flex: 1;
	}
	.switcher {
		width: auto;
		max-width: 40vw;
		min-height: 40px;
		padding: 0.3rem 0.5rem;
		font-weight: 600;
	}
	.tb-btn {
		min-height: 40px;
		padding: 0.4rem 0.7rem;
	}
	.icon-only {
		width: 40px;
		padding: 0;
	}
	.finder {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		flex: 0 1 26rem;
		min-width: 12rem;
		min-height: 40px;
		padding: 0.35rem 0.5rem 0.35rem 0.75rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--bg);
		color: var(--muted);
		text-decoration: none;
		transition: border-color 0.15s;
	}
	.finder:hover {
		border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
		background: var(--surface);
	}
	.finder-text {
		flex: 1;
	}
	kbd {
		font: inherit;
		font-size: 0.72rem;
		font-weight: 600;
		padding: 0.1rem 0.4rem;
		border: 1px solid var(--border);
		border-bottom-width: 2px;
		border-radius: 5px;
		background: var(--surface);
		color: var(--muted);
	}
	form {
		display: contents;
	}
	.when-dark {
		display: none;
	}
	.when-light,
	.when-dark {
		line-height: 0;
	}
	:global(:root[data-theme='dark']) .when-dark {
		display: inline;
	}
	:global(:root[data-theme='dark']) .when-light {
		display: none;
	}
	@media (prefers-color-scheme: dark) {
		:global(:root[data-theme='system']) .when-dark {
			display: inline;
		}
		:global(:root[data-theme='system']) .when-light {
			display: none;
		}
	}
	.only-desktop {
		display: none;
	}
	@media (max-width: 767.98px) {
		.label-wide {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip: rect(0 0 0 0);
			white-space: nowrap;
		}
		.tb-btn {
			width: 40px;
			padding: 0;
		}
	}
	@media (min-width: 768px) {
		.only-mobile {
			display: none;
		}
		.only-desktop {
			display: flex;
		}
		form.only-desktop {
			display: contents;
		}
		.topbar {
			padding-inline: 1.5rem;
		}
	}
</style>
