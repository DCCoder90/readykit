<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import {
		ACCENT_PRESETS,
		accentPair,
		type AccentId,
		type Density,
		type Theme
	} from '#lib/prefs.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const THEME_LABELS: Record<Theme, () => string> = {
		system: m.theme_system,
		light: m.theme_light,
		dark: m.theme_dark
	};
	const DENSITY_LABELS: Record<Density, () => string> = {
		comfortable: m.density_comfortable,
		compact: m.density_compact
	};
	const ACCENT_LABELS: Record<AccentId, () => string> = {
		forest: m.accent_forest,
		ocean: m.accent_ocean,
		teal: m.accent_teal,
		plum: m.accent_plum,
		ember: m.accent_ember,
		slate: m.accent_slate
	};

	const isCustom = $derived(!ACCENT_PRESETS.some((a) => a.id === data.prefs.accent));
	const custom = $derived(accentPair(data.prefs.accent));
	let customRadio: HTMLInputElement | undefined = $state();
</script>

<svelte:head><title>{m.appearance_title()} · {m.app_name()}</title></svelte:head>

<main class="page narrow">
	<p><a href="/settings">{m.user_settings()}</a></p>
	<h1>{m.appearance_title()}</h1>
	<p class="muted">{m.appearance_intro()}</p>
	<FormError error={form?.error} issues={form?.issues} />
	{#if form && 'applied' in form}<p class="ok" role="status">{m.appearance_applied()}</p>{/if}
	<form
		method="post"
		action="?/save"
		class="card stack"
		use:enhance={() =>
			({ update }) =>
				update({ reset: false })}
	>
		<fieldset>
			<legend>{m.appearance_theme()}</legend>
			{#each Object.entries(THEME_LABELS) as [value, label] (value)}
				<label class="check">
					<input type="radio" name="theme" {value} checked={data.prefs.theme === value} />
					{label()}
				</label>
			{/each}
		</fieldset>

		<fieldset>
			<legend>{m.appearance_accent()}</legend>
			<div class="swatches">
				{#each ACCENT_PRESETS as a (a.id)}
					<label class="check swatch">
						<input type="radio" name="accent" value={a.id} checked={data.prefs.accent === a.id} />
						<span class="dot" style:--l={a.light} style:--d={a.dark} aria-hidden="true"></span>
						{ACCENT_LABELS[a.id]()}
					</label>
				{/each}
				<label class="check swatch">
					<input
						type="radio"
						name="accent"
						value="custom"
						checked={isCustom}
						bind:this={customRadio}
					/>
					{m.accent_custom()}
				</label>
				<input
					type="color"
					name="custom_accent"
					aria-label={m.accent_custom_pick()}
					value={isCustom ? data.prefs.accent : custom.light}
					oninput={() => {
						if (customRadio) customRadio.checked = true;
					}}
				/>
			</div>
		</fieldset>

		<fieldset>
			<legend>{m.appearance_density()}</legend>
			{#each Object.entries(DENSITY_LABELS) as [value, label] (value)}
				<label class="check">
					<input type="radio" name="density" {value} checked={data.prefs.density === value} />
					{label()}
				</label>
			{/each}
			<p class="small muted">{m.density_hint()}</p>
		</fieldset>

		<button class="primary" type="submit">{m.appearance_apply()}</button>
	</form>
</main>

<style>
	.swatches {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
		gap: 0.5rem;
		align-items: center;
	}
	.swatch {
		gap: 0.4rem;
		min-height: 44px;
	}
	.dot {
		width: 1.4rem;
		height: 1.4rem;
		border-radius: 50%;
		border: 1px solid var(--border);
		background: linear-gradient(135deg, var(--l) 50%, var(--d) 50%);
		flex: none;
	}
</style>
