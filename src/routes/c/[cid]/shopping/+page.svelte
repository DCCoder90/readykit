<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { fmtNumber } from '#lib/format.ts';
	import FormError from '#lib/components/FormError.svelte';
	import { reasonText } from '#lib/labels.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
</script>

<svelte:head><title>{m.shopping_title()} · {data.collection.name}</title></svelte:head>

<main class="page">
	<h1>{m.shopping_title()}</h1>
	<FormError error={form?.error} issues={form?.issues} />
	{#if data.open.length}
		<ul class="list" data-testid="shopping-open">
			{#each data.open as r (r.id)}
				<li>
					<div class="row spread">
						<span>
							{#if r.item_id}<a href="{base}/items/{r.item_id}">{r.text}</a>{:else}{r.text}{/if}
							{#if r.quantity !== null}<strong>
									× {fmtNumber(r.quantity)}
									{r.item_unit ?? ''}
								</strong>{/if}
						</span>
						<span class="badge">
							{r.source === 'auto' ? m.shopping_auto() : m.shopping_manual()}
						</span>
					</div>
					{#if r.reason}<div class="small muted">{reasonText(r.reason)}</div>{/if}
					{#if data.canWrite}
						<div class="actions">
							<form method="post" action="?/status" use:enhance>
								<input type="hidden" name="id" value={r.id} /><input
									type="hidden"
									name="status"
									value="bought"
								/>
								<button type="submit" class="primary">{m.shopping_bought()}</button>
							</form>
							<form method="post" action="?/status" use:enhance>
								<input type="hidden" name="id" value={r.id} /><input
									type="hidden"
									name="status"
									value="dismissed"
								/>
								<button type="submit">{m.shopping_dismiss()}</button>
							</form>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">{m.shopping_empty()}</p>
	{/if}

	{#if data.canWrite}
		<form method="post" action="?/add" use:enhance class="card stack">
			<div class="grid2">
				<div class="field">
					<label for="s-text">{m.shopping_what()}</label>
					<input id="s-text" name="text" required />
				</div>
				<div class="field">
					<label for="s-qty">{m.field_quantity()}</label>
					<input id="s-qty" name="quantity" inputmode="decimal" />
				</div>
			</div>
			<button type="submit" class="primary">{m.shopping_add()}</button>
		</form>
	{/if}

	{#if data.done.length}
		<details>
			<summary>{m.shopping_done()}</summary>
			<ul class="list">
				{#each data.done as r (r.id)}
					<li class="row spread">
						<span class="muted">
							{r.text}{#if r.quantity !== null}
								× {fmtNumber(r.quantity)}{/if} · {r.status === 'bought'
								? m.shopping_status_bought()
								: m.shopping_status_dismissed()}
						</span>
						{#if data.canWrite}
							<form method="post" action="?/status" use:enhance>
								<input type="hidden" name="id" value={r.id} /><input
									type="hidden"
									name="status"
									value="open"
								/>
								<button type="submit">{m.shopping_reopen()}</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		</details>
	{/if}
</main>
