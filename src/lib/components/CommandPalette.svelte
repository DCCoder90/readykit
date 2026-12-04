<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import type { IconName } from '#lib/icons.ts';
	import type { NavContext } from '#lib/nav.ts';
	import { queryTokens } from '#lib/text.ts';
	import type { ShellView } from '#lib/views.ts';
	import {
		HIT_GROUP,
		HIT_ICON,
		PALETTE_DEBOUNCE_MS,
		PALETTE_MAX_Q,
		allResultsHref,
		filterCommands,
		highlight,
		paletteCommands,
		viewCommands,
		type Command,
		type HitGroup,
		type PaletteHit
	} from '#lib/palette.ts';

	/**
	 * The command palette (Ctrl/Cmd+K, `/`, or any `[data-palette-trigger]` link). Mounted once in
	 * AppShell. Without JavaScript the trigger links still lead to the items list.
	 */
	let {
		ctx,
		canWrite,
		views = []
	}: { ctx: NavContext; canWrite: boolean; views?: ShellView[] } = $props();

	interface Option {
		key: string;
		icon: IconName;
		label: string;
		detail?: string | null;
		badge?: string;
		href?: string;
		run?: Command['run'];
		/** Mark the words the query matched. */
		marks: boolean;
	}
	interface Section {
		key: string;
		heading: string;
		options: (Option & { index: number })[];
	}

	let dialog: HTMLDialogElement | undefined = $state();
	let input: HTMLInputElement | undefined = $state();
	let open = $state(false);
	let q = $state('');
	let hits = $state<PaletteHit[]>([]);
	/** The query `hits` answer ('' = none asked yet). */
	let hitsFor = $state('');
	let status = $state<'idle' | 'loading' | 'offline' | 'failed'>('idle');
	let active = $state(0);

	let returnTo: HTMLElement | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let controller: AbortController | null = null;
	/** Enter was pressed before the results for the current query arrived. */
	let enterWhenReady = false;

	const text = $derived(q.trim());
	const tokens = $derived(queryTokens(text));
	const commands = $derived(paletteCommands(ctx, canWrite));
	const viewCmds = $derived(viewCommands(views));

	const GROUP_HEADING: Record<HitGroup, () => string> = {
		items: m.palette_group_items,
		locations: m.palette_group_locations,
		templates: m.palette_group_templates,
		groups: m.palette_group_groups,
		categories: m.palette_group_categories,
		tags: m.palette_group_tags
	};

	const sections = $derived.by<Section[]>(() => {
		const out: { key: string; heading: string; options: Option[] }[] = [];
		if (tokens.length && hitsFor === text) {
			const byGroup: Partial<Record<HitGroup, Option[]>> = {};
			for (const h of hits) {
				const g = HIT_GROUP[h.kind];
				const list = (byGroup[g] ??= []);
				list.push({
					key: `${h.kind}:${h.id}`,
					icon: h.barcode ? 'barcode' : HIT_ICON[h.kind],
					label: h.name,
					detail: h.detail,
					badge: h.barcode ? m.palette_barcode() : h.kind === 'kit' ? m.palette_kit() : undefined,
					href: h.href,
					marks: true
				});
			}
			if (byGroup.items && ctx.collectionId)
				byGroup.items.push({
					key: 'all',
					icon: 'arrow',
					label: m.palette_all({ q: text }),
					href: allResultsHref(ctx.collectionId, text),
					marks: false
				});
			for (const [g, options] of Object.entries(byGroup) as [HitGroup, Option[]][])
				out.push({ key: g, heading: GROUP_HEADING[g](), options });
		}
		// saved views (the person's own titles), before the actions
		const viewOptions = filterCommands(viewCmds, tokens, (c) => c.label).map((c) => ({
			key: `cmd:${c.id}`,
			icon: c.icon,
			label: c.label,
			href: c.href,
			marks: true
		}));
		if (viewOptions.length)
			out.push({ key: 'views', heading: m.views_heading(), options: viewOptions });
		const label = (c: Command) => m[c.label]();
		const shown = filterCommands(commands, tokens, label);
		for (const group of ['actions', 'pages'] as const) {
			const options = shown
				.filter((c) => c.group === group)
				.map((c) => ({
					key: `cmd:${c.id}`,
					icon: c.icon,
					label: label(c),
					href: c.href,
					run: c.run,
					marks: true
				}));
			if (options.length)
				out.push({
					key: group,
					heading: group === 'actions' ? m.palette_group_actions() : m.palette_group_pages(),
					options
				});
		}
		let index = 0;
		return out.map((s) => ({ ...s, options: s.options.map((o) => ({ ...o, index: index++ })) }));
	});
	const flat = $derived(sections.flatMap((s) => s.options));
	const optId = (i: number) => `palette-opt-${i}`;
	const live = $derived(
		!tokens.length
			? ''
			: status === 'loading'
				? m.palette_looking()
				: m.palette_count({ count: flat.length })
	);

	$effect(() => {
		if (active >= flat.length) active = Math.max(0, flat.length - 1);
	});
	$effect(() => {
		if (open) document.getElementById(optId(active))?.scrollIntoView({ block: 'nearest' });
	});

	async function show() {
		syncClosed();
		if (open || !dialog) return;
		returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		q = '';
		hits = [];
		hitsFor = '';
		status = 'idle';
		active = 0;
		open = true;
		dialog.showModal();
		await tick();
		input?.focus();
	}

	function hide() {
		dialog?.close();
	}

	/**
	 * The browser closes the dialog (Esc) and puts focus back at once, but its `close` event comes
	 * a task later; a key pressed in between must already see the palette closed.
	 */
	function syncClosed() {
		if (open && dialog && !dialog.open) onclose();
	}

	function onclose() {
		// a late `close` event after the palette was opened again is stale
		if (!open || dialog?.open) return;
		open = false;
		clearTimeout(timer);
		controller?.abort();
		controller = null;
		enterWhenReady = false;
		const back = returnTo;
		returnTo = null;
		if (back?.isConnected) back.focus();
	}

	function oninput() {
		active = 0;
		enterWhenReady = false;
		clearTimeout(timer);
		controller?.abort();
		controller = null;
		const t = q.trim();
		if (!ctx.collectionId || !queryTokens(t).length) {
			hits = [];
			hitsFor = t;
			status = 'idle';
			return;
		}
		status = 'loading';
		timer = setTimeout(() => void load(ctx.collectionId ?? '', t), PALETTE_DEBOUNCE_MS);
	}

	async function load(cid: string, t: string) {
		const c = new AbortController();
		controller = c;
		try {
			const res = await fetch(`/c/${cid}/search.json?` + new URLSearchParams({ q: t }).toString(), {
				signal: c.signal,
				headers: { accept: 'application/json' }
			});
			if (!res.ok) throw new Error(String(res.status));
			const body = (await res.json()) as { hits: PaletteHit[] };
			if (c.signal.aborted) return;
			hits = body.hits;
			hitsFor = t;
			status = 'idle';
			active = 0;
			if (enterWhenReady) {
				enterWhenReady = false;
				const first = flat[0];
				if (first) await choose(first);
			}
		} catch (e) {
			if (c.signal.aborted) return;
			hits = [];
			hitsFor = t;
			status = !navigator.onLine || e instanceof TypeError ? 'offline' : 'failed';
		} finally {
			if (controller === c) controller = null;
		}
	}

	async function choose(o: Option | undefined) {
		if (!o) return;
		hide();
		if (o.run === 'theme') await toggleTheme();
		else if (o.href) await goto(o.href);
	}

	/** Same as the top bar's toggle: flip what is on screen now and save it. */
	async function toggleTheme() {
		const root = document.documentElement;
		const t = root.dataset.theme;
		const shown =
			t === 'light' || t === 'dark'
				? t
				: matchMedia('(prefers-color-scheme: dark)').matches
					? 'dark'
					: 'light';
		const next = shown === 'dark' ? 'light' : 'dark';
		root.dataset.theme = next;
		const body = new FormData();
		body.set('theme', next);
		await fetch('/settings/appearance?/theme', {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		});
		await invalidateAll();
	}

	function onkeydown(e: KeyboardEvent) {
		const n = flat.length;
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			if (n) active = (active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
		} else if (e.key === 'Home' || e.key === 'End') {
			if (!n) return;
			e.preventDefault();
			active = e.key === 'Home' ? 0 : n - 1;
		} else if (e.key === 'Enter') {
			e.preventDefault();
			if ((e.ctrlKey || e.metaKey) && ctx.collectionId && tokens.length) {
				hide();
				void goto(allResultsHref(ctx.collectionId, text));
			} else if (tokens.length && hitsFor !== text && status === 'loading') {
				enterWhenReady = true;
			} else void choose(flat[active]);
		}
	}

	const inField = (t: EventTarget | null) =>
		t instanceof HTMLElement &&
		(t.isContentEditable ||
			t.tagName === 'INPUT' ||
			t.tagName === 'TEXTAREA' ||
			t.tagName === 'SELECT');

	function onWindowKey(e: KeyboardEvent) {
		if (e.defaultPrevented || e.altKey) return;
		syncClosed();
		if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			if (open) hide();
			else void show();
		} else if (e.key === '/' && !e.ctrlKey && !e.metaKey && !open && !inField(e.target)) {
			e.preventDefault();
			void show();
		}
	}

	onMount(() => {
		// capture phase: runs before SvelteKit's link handler, which then sees defaultPrevented
		const onClick = (e: MouseEvent) => {
			if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
			const trigger = e.target instanceof Element && e.target.closest('[data-palette-trigger]');
			if (!trigger) return;
			e.preventDefault();
			void show();
		};
		document.addEventListener('click', onClick, true);
		return () => document.removeEventListener('click', onClick, true);
	});
</script>

<svelte:window onkeydown={onWindowKey} />

<!-- clicking the backdrop (the dialog itself, outside the panel) closes it; Esc is native -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<dialog
	bind:this={dialog}
	class="palette"
	aria-label={m.palette_title()}
	{onclose}
	onclick={(e) => e.target === dialog && hide()}
>
	{#if open}
		<div class="pal">
			<div class="pal-head">
				<span class="pal-lead" aria-hidden="true"><Icon name="search" size={19} /></span>
				<input
					bind:this={input}
					bind:value={q}
					{oninput}
					{onkeydown}
					type="text"
					role="combobox"
					aria-label={m.palette_input()}
					aria-expanded="true"
					aria-controls="palette-list"
					aria-autocomplete="list"
					aria-activedescendant={flat[active] ? optId(active) : undefined}
					placeholder={m.palette_placeholder()}
					maxlength={PALETTE_MAX_Q}
					autocomplete="off"
					autocapitalize="off"
					spellcheck="false"
					enterkeyhint="go"
				/>
				{#if status === 'loading'}<span class="pal-spin" aria-hidden="true"></span>{/if}
				<button type="button" class="pal-close" aria-label={m.palette_close()} onclick={hide}>
					<Icon name="close" size={18} />
				</button>
			</div>

			<div id="palette-list" class="pal-list" role="listbox" aria-label={m.palette_results()}>
				{#each sections as s (s.key)}
					<div class="pal-section" role="group" aria-labelledby="palette-g-{s.key}">
						<div class="pal-heading" id="palette-g-{s.key}" aria-hidden="true">{s.heading}</div>
						{#each s.options as o (o.key)}
							<!-- options are chosen with the keyboard through the input (aria-activedescendant) -->
							<!-- svelte-ignore a11y_click_events_have_key_events -->
							<div
								id={optId(o.index)}
								class="pal-opt"
								class:active={o.index === active}
								role="option"
								tabindex="-1"
								aria-selected={o.index === active}
								onmousedown={(e) => e.preventDefault()}
								onmousemove={() => {
									if (active !== o.index) active = o.index;
								}}
								onclick={() => void choose(o)}
							>
								<span class="pal-icon"><Icon name={o.icon} size={17} /></span>
								<span class="pal-text">
									<span class="pal-label">
										{#each highlight(o.label, o.marks ? tokens : []) as seg, i (i)}{#if seg.hit}<mark>
													{seg.text}
												</mark>{:else}{seg.text}{/if}{/each}
									</span>
									{#if o.detail}<span class="pal-detail">{o.detail}</span>{/if}
								</span>
								{#if o.badge}<span class="pal-badge">{o.badge}</span>{/if}
								<span class="pal-go"><Icon name="enter" size={15} /></span>
							</div>
						{/each}
					</div>
				{/each}
			</div>

			{#if status === 'offline'}
				<p class="pal-note">
					<Icon name="offline" size={16} />
					<span>{m.palette_offline()} <a href="/offline">{m.palette_offline_link()}</a></span>
				</p>
			{:else if status === 'failed'}
				<p class="pal-note">{m.palette_failed()}</p>
			{:else if tokens.length && hitsFor === text && !flat.length}
				<p class="pal-note">{m.palette_none({ q: text })}</p>
			{/if}

			<div class="visually-hidden" aria-live="polite" aria-atomic="true">{live}</div>

			<div class="pal-foot" aria-hidden="true">
				<span><kbd>↑</kbd><kbd>↓</kbd> {m.palette_hint_move()}</span>
				<span><kbd>{m.palette_key_enter()}</kbd> {m.palette_hint_open()}</span>
				{#if ctx.collectionId}<span>
						<kbd>{m.palette_key_all()}</kbd>
						{m.palette_hint_all()}
					</span>{/if}
				<span class="pal-foot-end"><kbd>{m.palette_key_esc()}</kbd> {m.palette_hint_close()}</span>
			</div>
		</div>
	{/if}
</dialog>

<style>
	.palette {
		width: min(42rem, calc(100vw - 1.5rem));
		max-width: none;
		max-height: none;
		margin: 12vh auto auto;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		color: var(--text);
		box-shadow:
			0 24px 60px rgb(0 0 0 / 0.28),
			0 4px 14px rgb(0 0 0 / 0.12);
		overflow: hidden;
	}
	.palette[open] {
		animation: pal-in 0.12s ease-out;
	}
	.palette::backdrop {
		background: rgb(10 12 10 / 0.42);
		backdrop-filter: blur(2px);
	}
	@keyframes pal-in {
		from {
			opacity: 0;
			transform: translateY(-6px) scale(0.985);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.palette[open] {
			animation: none;
		}
	}
	.pal {
		display: flex;
		flex-direction: column;
		max-height: min(34rem, 76vh);
	}
	.pal-head {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.5rem 0.6rem 0.5rem 0.95rem;
		border-bottom: 1px solid var(--border);
	}
	.pal-lead {
		display: inline-flex;
		color: var(--muted);
	}
	.pal-head input {
		flex: 1;
		min-width: 0;
		min-height: 44px;
		padding: 0.3rem 0;
		border: 0;
		background: transparent;
		color: var(--text);
		font-size: 1.05rem;
		box-shadow: none;
		outline: none;
	}
	.pal-spin {
		width: 15px;
		height: 15px;
		border: 2px solid var(--border);
		border-top-color: var(--accent);
		border-radius: 50%;
		animation: pal-spin 0.7s linear infinite;
	}
	@keyframes pal-spin {
		to {
			transform: rotate(360deg);
		}
	}
	.pal-close {
		display: inline-grid;
		place-items: center;
		width: 36px;
		height: 36px;
		min-height: 0;
		padding: 0;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--muted);
	}
	.pal-close:hover {
		background: var(--bg);
		color: var(--text);
	}
	.pal-list {
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0.35rem 0.4rem 0.5rem;
	}
	.pal-list:empty {
		display: none;
	}
	.pal-heading {
		padding: 0.6rem 0.6rem 0.3rem;
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.pal-opt {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		min-height: 44px;
		padding: 0.4rem 0.6rem;
		border-radius: 9px;
		cursor: pointer;
		scroll-margin: 2.2rem 0 0.4rem;
	}
	.pal-opt.active {
		background: color-mix(in srgb, var(--accent) 13%, var(--surface));
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.pal-icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 30px;
		height: 30px;
		border-radius: 8px;
		background: var(--bg);
		color: var(--muted);
	}
	.pal-opt.active .pal-icon {
		background: var(--accent);
		color: var(--accent-text);
	}
	.pal-text {
		display: flex;
		flex: 1;
		min-width: 0;
		align-items: baseline;
		gap: 0.6rem;
	}
	.pal-label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pal-label mark {
		background: none;
		color: inherit;
		font-weight: 700;
		text-decoration: underline;
		text-decoration-color: color-mix(in srgb, var(--accent) 60%, transparent);
		text-decoration-thickness: 2px;
		text-underline-offset: 3px;
	}
	.pal-detail {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.85rem;
		color: var(--muted);
	}
	.pal-badge {
		flex: none;
		padding: 0.05rem 0.45rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		font-size: 0.72rem;
		font-weight: 600;
		color: var(--muted);
	}
	.pal-go {
		display: inline-flex;
		flex: none;
		color: var(--muted);
		visibility: hidden;
	}
	.pal-opt.active .pal-go {
		visibility: visible;
	}
	.pal-note {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0;
		padding: 0.9rem 1rem;
		color: var(--muted);
		border-top: 1px solid var(--border);
	}
	.pal-foot {
		display: none;
		flex-wrap: wrap;
		gap: 0.4rem 1rem;
		padding: 0.5rem 0.9rem;
		border-top: 1px solid var(--border);
		background: var(--bg);
		font-size: 0.78rem;
		color: var(--muted);
	}
	.pal-foot-end {
		margin-left: auto;
	}
	kbd {
		display: inline-block;
		min-width: 1.4em;
		margin-right: 0.15rem;
		padding: 0 0.35rem;
		border: 1px solid var(--border);
		border-bottom-width: 2px;
		border-radius: 5px;
		background: var(--surface);
		font: inherit;
		font-weight: 600;
		text-align: center;
	}
	@media (min-width: 768px) {
		.pal-foot {
			display: flex;
		}
	}
	@media (max-width: 767.98px) {
		.palette {
			margin-top: 0.75rem;
		}
		.pal {
			max-height: calc(100dvh - 6rem);
		}
		.pal-go {
			display: none;
		}
	}
</style>
