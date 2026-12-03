<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';

	interface Line {
		label: string;
		required_qty: number | string;
		match: { tag?: string; category?: string; nameContains?: string } | null;
	}
	let {
		values = { name: '', description: '', lines: [] },
		tags,
		categories,
		submitLabel
	}: {
		values?: { name: string; description: string | null; lines: Line[] };
		tags: { id: string; name: string }[];
		categories: { id: string; name: string }[];
		submitLabel: string;
	} = $props();

	const blank = (): Line => ({ label: '', required_qty: '1', match: null });
	// three empty rows work without JavaScript; "Add line" adds more
	// svelte-ignore state_referenced_locally
	let lines = $state<Line[]>([...values.lines, blank(), blank(), blank()]);
</script>

<div class="field">
	<label for="t-name">{m.field_name()}</label>
	<input
		id="t-name"
		name="name"
		required
		defaultValue={values.name}
		placeholder={m.template_name_placeholder()}
	/>
</div>
<div class="field">
	<label for="t-desc">{m.field_description()}</label>
	<input id="t-desc" name="description" defaultValue={values.description ?? ''} />
</div>
<fieldset>
	<legend>{m.template_lines()}</legend>
	<p class="small muted">{m.template_lines_hint()}</p>
	{#each lines as line, i (i)}
		<div class="card stack line" data-testid="template-line">
			<div class="grid2">
				<div class="field">
					<label for="l-label-{i}">{m.template_line_label()}</label>
					<input id="l-label-{i}" name="line_{i}_label" defaultValue={line.label} />
				</div>
				<div class="field">
					<label for="l-qty-{i}">{m.template_line_qty()}</label>
					<input
						id="l-qty-{i}"
						name="line_{i}_qty"
						inputmode="decimal"
						defaultValue={String(line.required_qty)}
					/>
				</div>
			</div>
			<div class="grid2">
				<div class="field">
					<label for="l-name-{i}">{m.template_match_name()}</label>
					<input
						id="l-name-{i}"
						name="line_{i}_name"
						defaultValue={line.match?.nameContains ?? ''}
					/>
				</div>
				<div class="field">
					<label for="l-tag-{i}">{m.field_tag()}</label>
					<select id="l-tag-{i}" name="line_{i}_tag" value={line.match?.tag ?? ''}>
						<option value="">{m.filter_any()}</option>
						{#each tags as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
						{#if line.match?.tag && !tags.some((t) => t.id === line.match?.tag)}
							<option value={line.match.tag}>{m.template_removed_tag()}</option>
						{/if}
					</select>
				</div>
			</div>
			<div class="field">
				<label for="l-cat-{i}">{m.field_category()}</label>
				<select id="l-cat-{i}" name="line_{i}_category" value={line.match?.category ?? ''}>
					<option value="">{m.filter_any()}</option>
					{#each categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
					{#if line.match?.category && !categories.some((c) => c.id === line.match?.category)}
						<option value={line.match.category}>{m.template_removed_category()}</option>
					{/if}
				</select>
			</div>
		</div>
	{/each}
	<button type="button" onclick={() => lines.push(blank())}>{m.template_add_line()}</button>
</fieldset>
<button class="primary" type="submit">{submitLabel}</button>
