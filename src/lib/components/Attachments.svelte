<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { errorText } from '#lib/i18n.ts';
	import { fmtBytes } from '#lib/format.ts';
	import { prepareUpload } from '#lib/client/image.ts';
	import CameraCapture from './CameraCapture.svelte';

	interface Att {
		id: string;
		filename: string;
		mime: string;
		size: number;
		kind: string;
		caption: string | null;
		is_primary: number;
		available_offline: number;
		thumb_key: string | null;
	}
	let {
		collectionId,
		ownerType,
		ownerId,
		attachments,
		canWrite
	}: {
		collectionId: string;
		ownerType: string;
		ownerId: string;
		attachments: Att[];
		canWrite: boolean;
	} = $props();

	let busy = $state(false);
	let error = $state<string | null>(null);
	let kind = $state('photo');
	let input: HTMLInputElement | undefined = $state();
	const url = (a: Att, thumb = false) =>
		`/c/${collectionId}/files/${a.id}${thumb ? '?v=thumb' : ''}`;
	const kindLabel = (k: string) =>
		k === 'photo'
			? m.attachment_kind_photo()
			: k === 'manual'
				? m.attachment_kind_manual()
				: k === 'receipt'
					? m.attachment_kind_receipt()
					: m.attachment_kind_other();

	/** Uploads files one by one; stops at the first refusal and reports it. */
	async function send(files: File[]): Promise<boolean> {
		try {
			for (const original of files) {
				const file = await prepareUpload(original);
				const fd = new FormData();
				fd.set('file', file);
				fd.set('owner_type', ownerType);
				fd.set('owner_id', ownerId);
				fd.set('kind', kind);
				const res = await fetch(`/c/${collectionId}/attachments`, { method: 'POST', body: fd });
				if (!res.ok) {
					const body = (await res.json().catch(() => ({}))) as { error?: string };
					error = body.error ?? 'internal';
					return false;
				}
			}
			return true;
		} catch {
			error = 'internal';
			return false;
		}
	}

	async function upload(files: FileList | File[] | null) {
		if (!files?.length) return;
		busy = true;
		error = null;
		try {
			await send(Array.from(files));
		} finally {
			busy = false;
			if (input) input.value = '';
			await invalidateAll();
		}
	}

	// Photos from the camera arrive one shot at a time, possibly faster than they upload: they wait
	// in a queue that is sent in order, and the list is refreshed once the queue is empty.
	const queue: File[] = [];
	let sending = $state(false);
	function captured(file: File) {
		queue.push(file);
		if (!sending) void drain();
	}
	async function drain() {
		sending = true;
		error = null;
		try {
			while (queue.length) if (!(await send(queue.splice(0, 1)))) queue.length = 0;
		} finally {
			sending = false;
			await invalidateAll();
		}
	}
</script>

<section aria-labelledby="att-{ownerId}">
	<h2 id="att-{ownerId}">{m.attachments_title()}</h2>
	{#if attachments.length}
		<ul class="list">
			{#each attachments as a (a.id)}
				<li class="row">
					{#if a.thumb_key}
						<a href={url(a)} target="_blank" rel="noopener">
							<img
								class="thumb"
								src={url(a, true)}
								alt={a.caption ?? a.filename}
								width="64"
								height="64"
								loading="lazy"
							/>
						</a>
					{/if}
					<div class="grow">
						<a href={url(a)} target="_blank" rel="noopener">{a.caption ?? a.filename}</a>
						<div class="small muted">
							{kindLabel(a.kind)} · {fmtBytes(a.size)}
							{#if a.is_primary}· <span class="badge ok">{m.attachment_primary()}</span>{/if}
							{#if a.available_offline}· <span class="badge">{m.attachment_offline()}</span>{/if}
						</div>
					</div>
					{#if canWrite}
						<form method="post" action="?/attachmentUpdate" use:enhance>
							<input type="hidden" name="attachment_id" value={a.id} />
							<input
								type="hidden"
								name="available_offline"
								value={a.available_offline ? '0' : '1'}
							/>
							<button type="submit" class="small">
								{a.available_offline ? m.attachment_offline_off() : m.attachment_offline_on()}
							</button>
						</form>
						<form method="post" action="?/attachmentDelete" use:enhance>
							<input type="hidden" name="attachment_id" value={a.id} />
							<button type="submit" class="danger small" aria-label={m.action_delete()}>
								{m.action_delete()}
							</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">{m.attachments_empty()}</p>
	{/if}
	{#if canWrite}
		<div class="card stack">
			{#if error}<p class="error" role="alert">{errorText(error)}</p>{/if}
			<div class="field">
				<label for="kind-{ownerId}">{m.attachment_kind()}</label>
				<select id="kind-{ownerId}" bind:value={kind}>
					<option value="photo">{m.attachment_kind_photo()}</option>
					<option value="manual">{m.attachment_kind_manual()}</option>
					<option value="receipt">{m.attachment_kind_receipt()}</option>
					<option value="other">{m.attachment_kind_other()}</option>
				</select>
			</div>
			<div class="row">
				<CameraCapture
					id={ownerId}
					onCapture={captured}
					uploading={sending}
					error={sending ? null : error}
				/>
			</div>
			<label for="file-{ownerId}">{m.attachment_upload()}</label>
			<input
				id="file-{ownerId}"
				bind:this={input}
				type="file"
				multiple
				accept="image/*,.heic,.heif,application/pdf,.txt,.md"
				disabled={busy}
				onchange={(e) => upload(e.currentTarget.files)}
			/>
			{#if busy || sending}<p class="muted" aria-live="polite">{m.attachment_uploading()}</p>{/if}
		</div>
	{/if}
</section>

<style>
	.thumb {
		width: 64px;
		height: 64px;
		object-fit: cover;
		border-radius: 6px;
	}
	.grow {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	button.small {
		min-height: 36px;
		padding: 0.25rem 0.6rem;
		font-size: 0.85rem;
	}
</style>
