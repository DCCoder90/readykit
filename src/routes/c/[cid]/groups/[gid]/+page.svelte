<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { fmtNumber, fmtPercent } from '#lib/format.ts';
	import FormError from '#lib/components/FormError.svelte';
	import GroupForm from '#lib/components/GroupForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
	const t = $derived(data.totals);
	const manual = $derived(data.group.membership === 'manual');
</script>

<svelte:head><title>{data.group.name} · {m.groups_title()}</title></svelte:head>

<main class="page narrow">
	<p class="small muted"><a href="{base}/groups">{m.groups_title()}</a></p>
	<h1>{data.group.name}</h1>
	{#if data.group.description}<p>{data.group.description}</p>{/if}

	<section class="card stack" aria-labelledby="h-total">
		<h2 id="h-total" class="visually-hidden">{m.group_total()}</h2>
		<div class="row spread">
			<span class="muted">{m.group_total()}</span>
			<strong data-testid="group-total">{fmtNumber(t.total.amount)} {t.total.unit}</strong>
		</div>
		{#if t.target && t.progress !== null}
			<progress max="1" value={Math.min(t.progress, 1)} aria-label={m.group_progress()}></progress>
			<span class="small" data-testid="group-progress">
				{m.group_of_target({
					percent: fmtPercent(t.progress),
					target: `${fmtNumber(t.target.amount)} ${t.target.unit}`
				})}
			</span>
		{/if}
		{#if t.days_of_supply !== null}
			<span data-testid="group-days">
				{m.group_days_of_supply({ days: fmtNumber(Math.floor(t.days_of_supply * 10) / 10) })}
			</span>
		{/if}
	</section>

	<FormError error={form?.error} issues={form?.issues} />
	{#if form && 'saved' in form}<p class="ok" role="status">{m.saved()}</p>{/if}

	<h2>{m.group_members()}</h2>
	<p class="small muted" data-testid="group-rule">
		{#if manual || !data.ruleSummary}
			{manual ? m.group_manual() : m.group_rule()}
		{:else}
			{@const parts = data.ruleSummary.conditions.map((c) => {
				const value = c.value ?? m.group_rule_cond_removed();
				const key = `${c.field}${c.negate ? '_not' : ''}` as const;
				return {
					tag: m.group_rule_cond_tag,
					tag_not: m.group_rule_cond_tag_not,
					category: m.group_rule_cond_category,
					category_not: m.group_rule_cond_category_not,
					name: m.group_rule_cond_name,
					name_not: m.group_rule_cond_name_not
				}[key]({ value });
			})}
			{data.ruleSummary.mode === 'any'
				? m.group_rule_summary_any({ conditions: parts.join(', ') })
				: m.group_rule_summary_all({ conditions: parts.join(', ') })}
		{/if}
	</p>
	{#if t.members.length}
		<ul class="list" data-testid="group-members">
			{#each t.members as mem (mem.item_id)}
				<li class="row spread">
					<a href="{base}/items/{mem.item_id}">{mem.name}</a>
					<span class="row">
						<span class="num">{fmtNumber(mem.amount)} {mem.unit}</span>
						{#if manual && data.canWrite}
							<form method="post" action="?/removeMember" use:enhance>
								<input type="hidden" name="item_id" value={mem.item_id} />
								<button type="submit" aria-label={m.group_remove_member({ name: mem.name })}>
									{m.action_remove()}
								</button>
							</form>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">{m.group_no_members()}</p>
	{/if}
	{#if t.excluded.length}
		<h3>{m.group_not_counted()}</h3>
		<ul class="list" data-testid="group-excluded">
			{#each t.excluded as x (x.item_id)}
				<li class="row spread">
					<a href="{base}/items/{x.item_id}">{x.name}</a>
					<span class="row">
						<span class="small muted">
							{x.reason === 'no_amount'
								? m.group_no_size()
								: x.reason === 'inactive'
									? m.group_inactive()
									: m.group_other_dimension()}
						</span>
						{#if manual && data.canWrite}
							<form method="post" action="?/removeMember" use:enhance>
								<input type="hidden" name="item_id" value={x.item_id} />
								<button type="submit" aria-label={m.group_remove_member({ name: x.name })}>
									{m.action_remove()}
								</button>
							</form>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	{/if}
	{#if manual && data.canWrite && data.candidates.length}
		<form method="post" action="?/addMember" use:enhance class="row">
			<label for="add-item" class="visually-hidden">{m.group_add_member()}</label>
			<select id="add-item" name="item_id" required style="flex:1">
				<option value="">{m.group_choose_item()}</option>
				{#each data.candidates as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
			</select>
			<button type="submit">{m.group_add_member()}</button>
		</form>
	{/if}

	{#if data.canWrite}
		<details>
			<summary>{m.group_edit()}</summary>
			{#key data.group.updated_at}
				<form method="post" action="?/update" class="stack">
					<GroupForm
						values={data.values}
						units={data.units}
						tags={data.tags}
						categories={data.categories}
						submitLabel={m.action_save()}
					/>
				</form>
			{/key}
		</details>
		<form method="post" action="?/delete" class="actions">
			<button class="danger" type="submit">{m.group_delete()}</button>
		</form>
	{/if}
</main>
