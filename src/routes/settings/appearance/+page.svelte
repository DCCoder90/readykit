<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import {
		isHidden,
		LANDING_DEFAULT,
		landingChoices,
		orderedSections,
		type NavContext,
		type NavSection
	} from '#lib/nav.ts';
	import {
		ACCENT_PRESETS,
		accentPair,
		type AccentId,
		type Density,
		type Theme
	} from '#lib/prefs.ts';
	import { viewLanding } from '#lib/views.ts';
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

	const SECTION_LABELS: Record<NavSection, () => string> = {
		inventory: m.nav_section_inventory,
		plan: m.nav_section_plan,
		organize: m.nav_section_organize,
		account: m.nav_section_account
	};
	const ctx = $derived<NavContext>({
		collectionId: data.collection?.id ?? null,
		role: data.role,
		isAdmin: data.user.is_instance_admin
	});
	const nav = $derived(data.prefs.nav);
	const sections = $derived(orderedSections(ctx, nav));
	const landings = $derived(landingChoices(ctx));
</script>

<svelte:head><title>{m.appearance_title()} · {m.app_name()}</title></svelte:head>

<main class="page">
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

	<h2 id="h-nav">{m.nav_prefs_title()}</h2>
	<p class="muted">{m.nav_prefs_intro()}</p>
	{#if form && 'navApplied' in form}<p class="ok" role="status">{m.nav_prefs_applied()}</p>{/if}
	<form
		method="post"
		action="?/nav"
		class="card stack"
		aria-labelledby="h-nav"
		data-testid="nav-prefs"
		use:enhance={() =>
			({ update }) =>
				update({ reset: false })}
	>
		{#each sections as s (s.id)}
			<table class="navprefs">
				<caption>{SECTION_LABELS[s.id]()}</caption>
				<thead>
					<tr>
						<th scope="col">{m.nav_prefs_page()}</th>
						<th scope="col" class="c">{m.nav_prefs_pinned()}</th>
						<th scope="col" class="c">{m.nav_prefs_hidden()}</th>
						<th scope="col" class="c">{m.nav_prefs_order()}</th>
					</tr>
				</thead>
				<tbody>
					{#each s.items as i, n (i.id)}
						{@const name = m[i.label]()}
						<tr class:dim={isHidden(i, nav)}>
							<th scope="row"><span class="pg"><Icon name={i.icon} size={18} />{name}</span></th>
							<td class="c">
								<input
									type="checkbox"
									name="pinned"
									value={i.id}
									checked={nav.pinned.includes(i.id)}
									aria-label={m.nav_pin_label({ name })}
								/>
							</td>
							<td class="c">
								{#if i.fixed}
									<span class="small muted">{m.nav_always_shown()}</span>
								{:else}
									<input
										type="checkbox"
										name="hidden"
										value={i.id}
										checked={nav.hidden.includes(i.id)}
										aria-label={m.nav_hide_label({ name })}
									/>
								{/if}
							</td>
							<td class="c moves">
								<button
									type="submit"
									name="move"
									value="{i.id}:up"
									class="mv"
									disabled={n === 0}
									aria-label={m.nav_move_up({ name })}
								>
									<Icon name="up" size={16} />
								</button>
								<button
									type="submit"
									name="move"
									value="{i.id}:down"
									class="mv"
									disabled={n === s.items.length - 1}
									aria-label={m.nav_move_down({ name })}
								>
									<Icon name="down" size={16} />
								</button>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/each}
		{#if landings.length}
			<div class="field">
				<label for="landing">{m.nav_landing()}</label>
				<select
					id="landing"
					name="landing"
					value={data.prefs.landing}
					aria-describedby="landing-hint"
				>
					<option value={LANDING_DEFAULT}>{m.nav_landing_dashboard()}</option>
					{#each landings as i (i.id)}<option value={i.id}>{m[i.label]()}</option>{/each}
					{#if data.views.length}
						<optgroup label={m.views_landing_group()}>
							{#each data.views as v (v.id)}<option value={viewLanding(v.id)}>
									{v.name}
								</option>{/each}
						</optgroup>
					{/if}
				</select>
				<span class="hint" id="landing-hint">{m.nav_landing_hint()}</span>
			</div>
		{/if}
		<button class="primary" type="submit">{m.nav_prefs_apply()}</button>
	</form>

	{#if data.collection}
		<h2 id="h-views">{m.views_manage_title()}</h2>
		<p class="muted">{m.views_manage_intro()}</p>
		{#if form && 'viewsChanged' in form}<p class="ok" role="status">{m.views_changed()}</p>{/if}
		{#if data.views.length}
			<ul class="card viewlist" aria-labelledby="h-views" data-testid="views-manage">
				{#each data.views as v, n (v.id)}
					<li>
						<form
							method="post"
							action="?/views"
							class="viewrow"
							use:enhance={() =>
								({ update }) =>
									update({ reset: false })}
						>
							<input type="hidden" name="cid" value={data.collection.id} />
							<input type="hidden" name="id" value={v.id} />
							<input
								name="name"
								value={v.name}
								required
								maxlength="60"
								autocomplete="off"
								aria-label={m.views_title_of({ view: v.name })}
							/>
							<button
								type="submit"
								name="op"
								value="retitle"
								aria-label={m.views_retitle_of({ view: v.name })}
							>
								{m.views_retitle()}
							</button>
							<span class="moves">
								<button
									type="submit"
									name="op"
									value="up"
									class="mv"
									formnovalidate
									disabled={n === 0}
									aria-label={m.views_move_up({ view: v.name })}
								>
									<Icon name="up" size={16} />
								</button>
								<button
									type="submit"
									name="op"
									value="down"
									class="mv"
									formnovalidate
									disabled={n === data.views.length - 1}
									aria-label={m.views_move_down({ view: v.name })}
								>
									<Icon name="down" size={16} />
								</button>
								<button
									type="submit"
									name="op"
									value="delete"
									class="mv"
									formnovalidate
									aria-label={m.views_delete_of({ view: v.name })}
								>
									<Icon name="close" size={16} />
								</button>
							</span>
						</form>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="small muted">{m.views_manage_empty()}</p>
		{/if}
	{/if}
</main>

<style>
	.navprefs {
		margin-bottom: 0.5rem;
	}
	.navprefs caption {
		text-align: left;
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted);
		padding: 0.25rem 0;
	}
	.navprefs thead th {
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--muted);
	}
	.navprefs th[scope='row'] {
		font-weight: 500;
	}
	.navprefs td,
	.navprefs th {
		vertical-align: middle;
	}
	.navprefs .c {
		text-align: center;
		width: 6.5rem;
		white-space: nowrap;
	}
	.navprefs input[type='checkbox'] {
		margin: 0;
		width: 1.1rem;
		height: 1.1rem;
	}
	.pg {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
	}
	.pg :global(.icon) {
		color: var(--muted);
	}
	tr.dim .pg {
		color: var(--muted);
		opacity: 0.7;
	}
	.moves {
		white-space: nowrap;
	}
	.mv {
		min-height: 32px;
		width: 32px;
		padding: 0;
	}
	.viewlist {
		list-style: none;
		padding: 0.25rem 0.75rem;
	}
	.viewlist li + li {
		border-top: 1px solid var(--border);
	}
	.viewrow {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		padding: 0.4rem 0;
	}
	.viewrow input[name='name'] {
		flex: 1 1 12rem;
		min-width: 0;
	}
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
