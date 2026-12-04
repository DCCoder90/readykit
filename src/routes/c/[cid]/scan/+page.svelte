<script lang="ts">
	import { goto } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';
	import BarcodeScanner from '#lib/components/BarcodeScanner.svelte';
	import FormError from '#lib/components/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
	const detected = (code: string) => goto(`${base}/scan?code=${encodeURIComponent(code)}`);
</script>

<svelte:head><title>{m.scan_title()} · {data.collection.name}</title></svelte:head>

<main class="page narrow">
	<h1>{m.scan_title()}</h1>
	<BarcodeScanner onDetect={(c: string) => void detected(c)} />
	<form method="get" class="row">
		<label class="visually-hidden" for="scan-code">{m.barcode_code()}</label>
		<input
			id="scan-code"
			name="code"
			autocapitalize="characters"
			autocomplete="off"
			placeholder={m.scan_type_code()}
			defaultValue={data.code ?? ''}
		/>
		<button type="submit">{m.scan_look_up()}</button>
	</form>
	{#if data.invalid}<p class="error" role="alert">{m.scan_invalid()}</p>{/if}

	{#if data.code}
		<section class="card stack" data-testid="scan-result">
			{#if data.matches.length > 1}
				<h2>{m.scan_several({ code: data.code })}</h2>
				<ul class="list">
					{#each data.matches as i (i.id)}
						<li><a class="rowlink" href="{base}/items/{i.id}">{i.name}</a></li>
					{/each}
				</ul>
			{:else}
				<h2>{m.scan_no_match({ code: data.code })}</h2>
				{#if data.hint}
					<p data-testid="off-hint">
						{m.scan_off_found({
							name: data.hint.name ?? '',
							brand: data.hint.brand ?? '',
							quantity: data.hint.quantity ?? ''
						})}
					</p>
					<p class="small muted">{m.scan_off_source()}</p>
				{:else if data.offEnabled}
					<p class="muted">{m.scan_off_unknown()}</p>
				{/if}
				{#if data.canWrite}
					<p><a class="btn primary" href={data.createUrl}>{m.scan_create()}</a></p>
					{#if data.items.length}
						<FormError error={form?.error} />
						<form method="post" action="?/attach" class="stack">
							<input type="hidden" name="code" value={data.code} />
							<div class="field">
								<label for="attach-item">{m.scan_attach()}</label>
								<select id="attach-item" name="item_id">
									{#each data.items as i (i.id)}<option value={i.id}>{i.name}</option>{/each}
								</select>
							</div>
							<button type="submit">{m.scan_attach_button()}</button>
						</form>
					{/if}
				{/if}
			{/if}
		</section>
	{/if}
</main>
