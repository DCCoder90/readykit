<script lang="ts">
	import { untrack } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { highlight } from '#lib/palette.ts';
	import { matchesTokens, queryTokens } from '#lib/text.ts';
	import {
		TAG_NAME_MAX,
		addTagValues,
		cleanTagName,
		newTagValue,
		parseTagValue,
		splitTagText,
		tagKey,
		valueForName
	} from '#lib/tags.ts';

	/**
	 * Type-in tags: chips for the chosen tags and a combobox that suggests tags as you type
	 * (Enter or comma adds, Backspace removes the last chip, pasting "a, b" adds both). Posts one
	 * hidden `name` input per chip (a tag id, or `new:<name>` when `allowCreate`); text typed but
	 * not yet added is posted as `<name>_text` when `allowCreate`.
	 *
	 * Without JavaScript: a comma-separated text input `<name>_text` (`allowCreate`), or a
	 * multiple select of the tags.
	 */
	type Tag = { id: string; name: string; color?: string | null };
	let {
		name,
		tags,
		selected = [],
		text = '',
		allowCreate = false,
		label,
		inputId,
		hint = ''
	}: {
		name: string;
		tags: Tag[];
		/** chosen values: tag ids (or `new:<name>`) */
		selected?: string[];
		/** comma-separated names to start with (a form posted without JavaScript) */
		text?: string;
		allowCreate?: boolean;
		label: string;
		inputId: string;
		hint?: string;
	} = $props();

	const MAX_OPTIONS = 8;

	interface Option {
		value: string;
		label: string;
		color: string | null;
		create: boolean;
	}

	let enhanced = $state(false);
	let chips = $state<string[]>([]);
	let draft = $state('');
	let open = $state(false);
	/** highlighted option; -1 = none (Enter then submits the form as usual) */
	let active = $state(-1);
	let inputEl: HTMLInputElement | undefined = $state();

	const listId = $derived(`${inputId}-list`);
	const hintId = $derived(`${inputId}-hint`);
	const byId = $derived(new Map(tags.map((t) => [t.id, t])));

	/** Names typed as text → values (known tags by id; unknown names only when creating). */
	function valuesForNames(names: string[]): string[] {
		const out: string[] = [];
		for (const n of names) {
			const v = valueForName(n, tags);
			if (allowCreate || !v.startsWith('new:')) out.push(v);
		}
		return out;
	}

	// (re)start from the props: on mount, and when the page gives a different selection
	let started = '';
	$effect(() => {
		const key = `${selected.join('\n')}\u0000${text}`;
		if (key === started) return;
		started = key;
		untrack(() => {
			chips = addTagValues([], [...selected, ...valuesForNames(splitTagText(text))], tags);
			enhanced = true;
		});
	});

	function chipOf(v: string): { label: string; color: string | null; created: boolean } {
		const p = parseTagValue(v);
		if (p && 'name' in p) return { label: p.name, color: null, created: true };
		const t = byId.get(v);
		return { label: t?.name ?? v, color: t?.color ?? null, created: false };
	}

	const tokens = $derived(queryTokens(draft));
	const typed = $derived(cleanTagName(draft));
	const chosenKeys = $derived(new Set(chips.map((v) => tagKey(chipOf(v).label))));
	const options = $derived.by((): Option[] => {
		const key = tagKey(typed);
		const found = tags
			.filter((t) => !chips.includes(t.id) && matchesTokens(t.name, tokens))
			// an exact name first
			.sort((a, b) => Number(tagKey(b.name) === key) - Number(tagKey(a.name) === key))
			.slice(0, MAX_OPTIONS)
			.map((t) => ({ value: t.id, label: t.name, color: t.color ?? null, create: false }));
		const known = tags.some((t) => tagKey(t.name) === key) || chosenKeys.has(key);
		if (allowCreate && typed && !known && typed.length <= TAG_NAME_MAX)
			found.push({ value: newTagValue(typed), label: typed, color: null, create: true });
		return found;
	});
	const expanded = $derived(open && options.length > 0);
	const optId = (i: number) => `${listId}-${i}`;

	function add(values: string[]) {
		chips = addTagValues(chips, values, tags);
	}
	function choose(o: Option) {
		add([o.value]);
		draft = '';
		active = -1;
		open = false;
		inputEl?.focus();
	}
	/** Adds what was typed: the highlighted suggestion, else the typed name. */
	function commit(): boolean {
		const o = active >= 0 ? options[active] : undefined;
		if (o) {
			choose(o);
			return true;
		}
		if (!typed) return false;
		const values = valuesForNames([typed]);
		if (values.length) add(values);
		draft = '';
		active = -1;
		open = false;
		return true;
	}
	function remove(v: string) {
		chips = chips.filter((c) => c !== v);
		inputEl?.focus();
	}

	function onkeydown(e: KeyboardEvent) {
		const n = options.length;
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			open = true;
			if (n) active = e.key === 'ArrowDown' ? (active + 1) % n : (active <= 0 ? n : active) - 1;
		} else if (e.key === 'Enter') {
			if (commit()) e.preventDefault();
		} else if (e.key === ',') {
			e.preventDefault();
			commit();
		} else if (e.key === 'Backspace' && !draft && chips.length) {
			chips = chips.slice(0, -1);
		} else if (e.key === 'Escape' && expanded) {
			e.preventDefault();
			open = false;
			active = -1;
		}
	}
	function oninput() {
		// a comma typed or pasted (or from a phone keyboard): the names before it become chips
		if (draft.includes(',')) {
			const cut = draft.lastIndexOf(',');
			add(valuesForNames(splitTagText(draft.slice(0, cut))));
			draft = draft.slice(cut + 1).trimStart();
		}
		open = true;
		active = typed ? 0 : -1;
	}
	function onpaste(e: ClipboardEvent) {
		const pasted = e.clipboardData?.getData('text') ?? '';
		if (!pasted.includes(',')) return;
		e.preventDefault();
		add(valuesForNames(splitTagText(draft + pasted)));
		draft = '';
		active = -1;
	}

	const fallbackText = $derived(
		[...selected.map((v) => chipOf(v).label), ...(text ? [text] : [])].join(', ')
	);
	const live = $derived(expanded ? m.tags_suggestion_count({ count: options.length }) : '');
</script>

<div class="field taginput">
	<label for={inputId}>{label}</label>
	{#if !enhanced && allowCreate}
		<input
			id={inputId}
			name="{name}_text"
			value={fallbackText}
			autocomplete="off"
			aria-describedby={hintId}
		/>
		<span class="hint" id={hintId}>{hint ? `${hint} ` : ''}{m.tags_comma_hint()}</span>
	{:else if !enhanced}
		<select id={inputId} {name} multiple>
			{#each tags as t (t.id)}<option value={t.id} selected={selected.includes(t.id)}>
					{t.name}
				</option>{/each}
		</select>
	{:else}
		<div class="box" class:expanded>
			{#each chips as v (v)}
				{@const c = chipOf(v)}
				<span class="tagchip" class:created={c.created}>
					{#if c.color}<span class="dot" style:background={c.color} aria-hidden="true"></span>{/if}
					<span>{c.label}</span>
					{#if c.created}<span class="newmark">{m.tags_new_marker()}</span>{/if}
					<button
						type="button"
						class="x"
						aria-label={m.tags_remove({ tag: c.label })}
						onclick={() => remove(v)}
					>
						<span aria-hidden="true">×</span>
					</button>
					<input type="hidden" {name} value={v} />
				</span>
			{/each}
			<input
				bind:this={inputEl}
				bind:value={draft}
				id={inputId}
				name={allowCreate ? `${name}_text` : undefined}
				type="text"
				autocomplete="off"
				role="combobox"
				aria-expanded={expanded}
				aria-controls={listId}
				aria-autocomplete="list"
				aria-activedescendant={expanded && active >= 0 ? optId(active) : undefined}
				aria-describedby={hint ? hintId : undefined}
				placeholder={chips.length ? '' : m.tags_placeholder()}
				{onkeydown}
				{oninput}
				{onpaste}
				onfocus={() => (open = true)}
				onblur={() => {
					open = false;
					active = -1;
				}}
			/>
			{#if expanded}
				<ul id={listId} class="suggest" role="listbox" aria-label={m.tags_suggestions()}>
					{#each options as o, i (o.value)}
						<!-- chosen with the keyboard through the input (aria-activedescendant) -->
						<!-- svelte-ignore a11y_click_events_have_key_events -->
						<li
							id={optId(i)}
							role="option"
							class:active={i === active}
							aria-selected={i === active}
							onmousedown={(e) => e.preventDefault()}
							onmousemove={() => {
								if (active !== i) active = i;
							}}
							onclick={() => choose(o)}
						>
							{#if o.create}
								{m.tags_create({ tag: o.label })}
							{:else}
								{#if o.color}<span class="dot" style:background={o.color} aria-hidden="true"
									></span>{/if}
								<span>
									{#each highlight(o.label, tokens) as seg, j (j)}{#if seg.hit}<mark>
												{seg.text}
											</mark>{:else}{seg.text}{/if}{/each}
								</span>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
		{#if hint}<span class="hint" id={hintId}>{hint}</span>{/if}
		<div class="visually-hidden" aria-live="polite" aria-atomic="true">{live}</div>
	{/if}
</div>

<style>
	.box {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
		min-height: var(--control-h);
		padding: 0.3rem 0.45rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.box:focus-within {
		outline: 2px solid var(--focus);
		outline-offset: 1px;
	}
	.box input {
		flex: 1;
		min-width: 8rem;
		border: 0;
		outline: 0;
		background: transparent;
		padding: 0.25rem;
		min-height: 0;
		box-shadow: none;
	}
	.tagchip {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.1rem 0.15rem 0.1rem 0.6rem;
		border-radius: 99px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		font-size: 0.875rem;
	}
	.tagchip.created {
		border-style: dashed;
	}
	.newmark {
		color: var(--muted);
		font-size: 0.75rem;
	}
	.dot {
		display: inline-block;
		width: 0.6rem;
		height: 0.6rem;
		border-radius: 50%;
		flex: none;
	}
	.x {
		min-height: 0;
		min-width: 0;
		width: 1.6rem;
		height: 1.6rem;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: var(--muted);
		font-weight: 700;
		line-height: 1;
	}
	.x:hover {
		background: var(--border);
		color: var(--text);
	}
	.suggest {
		position: absolute;
		z-index: 30;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		margin: 0;
		padding: 0.25rem;
		list-style: none;
		max-height: 16rem;
		overflow-y: auto;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.15);
	}
	.suggest li {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.45rem 0.6rem;
		border-radius: 6px;
		cursor: pointer;
	}
	.suggest li.active {
		background: color-mix(in srgb, var(--accent) 13%, var(--surface));
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.suggest mark {
		background: none;
		color: inherit;
		font-weight: 700;
		text-decoration: underline;
	}
</style>
