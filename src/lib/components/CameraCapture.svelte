<script lang="ts">
	/**
	 * "Take photo" for attachments (D-111). Where the browser can use the camera (getUserMedia, which
	 * needs HTTPS) it opens an in-app viewfinder in a modal dialog: each shutter press hands one JPEG
	 * to `onCapture`, and the dialog stays open for the next shot until Done. Otherwise, or when
	 * camera access is refused, it falls back to a file input with `capture="environment"`, which
	 * makes mobile browsers open the rear camera app directly. `capture` belongs on this dedicated
	 * input only: on the general file picker it would hide the photo library (issue #4).
	 */
	import { onDestroy, onMount } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { errorText } from '#lib/i18n.ts';

	let {
		id,
		onCapture,
		uploading = false,
		error = null
	}: {
		/** unique per page: several attachment sections can share one page */
		id: string;
		onCapture: (file: File) => void;
		uploading?: boolean;
		error?: string | null;
	} = $props();

	let dialog = $state<HTMLDialogElement>();
	let video = $state<HTMLVideoElement>();
	let stream: MediaStream | null = null;
	/** the in-app viewfinder can be offered (decided in the browser; the server renders the fallback) */
	let live = $state(false);
	let starting = $state(false);
	let ready = $state(false);
	let taken = $state(0);
	let flash = $state(false);
	let problem = $state<string | null>(null);
	let destroyed = false;

	onMount(() => {
		live = !!navigator.mediaDevices?.getUserMedia;
	});

	function stop() {
		ready = false;
		stream?.getTracks().forEach((t) => t.stop());
		stream = null;
		if (video) video.srcObject = null;
	}
	onDestroy(() => {
		destroyed = true;
		stop();
	});

	async function open() {
		if (starting || !dialog) return;
		problem = null;
		taken = 0;
		starting = true;
		dialog.showModal();
		let s: MediaStream;
		try {
			s = await navigator.mediaDevices.getUserMedia({
				video: {
					facingMode: { ideal: 'environment' },
					width: { ideal: 1920 },
					height: { ideal: 1080 }
				},
				audio: false
			});
		} catch {
			starting = false;
			dialog.close();
			live = false;
			problem = m.camera_denied();
			return;
		}
		starting = false;
		// the page was left, or the dialog closed, while the permission prompt was open
		if (destroyed || !dialog.open) {
			s.getTracks().forEach((t) => t.stop());
			return;
		}
		stream = s;
		if (!video) return;
		video.srcObject = s;
		try {
			await video.play();
			ready = true;
		} catch {
			stop();
		}
	}

	function close() {
		dialog?.close();
	}

	function shoot() {
		if (!video || !ready || !video.videoWidth) return;
		const canvas = document.createElement('canvas');
		canvas.width = video.videoWidth;
		canvas.height = video.videoHeight;
		canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
		canvas.toBlob(
			(blob) => {
				if (!blob) return;
				const stamp = new Date().toISOString().replace(/[:.]/g, '-');
				onCapture(new File([blob], `photo-${stamp}.jpg`, { type: 'image/jpeg' }));
				taken += 1;
				flash = true;
				setTimeout(() => (flash = false), 150);
			},
			'image/jpeg',
			0.92
		);
	}

	function fromCameraApp(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		for (const file of Array.from(input.files ?? [])) onCapture(file);
		input.value = '';
	}

	function backdropClose(e: MouseEvent) {
		if (e.target === dialog) close();
	}
</script>

{#if live}
	<button type="button" class="btn" data-testid="take-photo" onclick={open}>
		{m.attachment_take_photo()}
	</button>
{:else}
	<label class="btn" data-testid="take-photo">
		{m.attachment_take_photo()}
		<input
			id="capture-{id}"
			type="file"
			accept="image/*"
			capture="environment"
			class="visually-hidden"
			onchange={fromCameraApp}
		/>
	</label>
{/if}
{#if problem}<p class="warn" role="alert">{problem}</p>{/if}

<!-- Escape closes a modal dialog natively; the click handler only adds closing on a backdrop click -->
<dialog
	bind:this={dialog}
	class="camera"
	aria-labelledby="camera-title-{id}"
	onclose={stop}
	onclick={backdropClose}
	data-testid="camera"
>
	<div class="stack">
		<h2 id="camera-title-{id}">{m.camera_title()}</h2>
		<video bind:this={video} class:flash playsinline muted></video>
		{#if starting}<p class="muted" aria-live="polite">{m.camera_starting()}</p>{/if}
		{#if error}<p class="error" role="alert">{errorText(error)}</p>{/if}
		<p class="small muted" aria-live="polite" data-testid="camera-count">
			{#if taken}{m.camera_taken({ count: taken })}{/if}{#if uploading}
				{taken ? ' · ' : ''}{m.attachment_uploading()}{/if}
		</p>
		<div class="row">
			<button type="button" class="btn primary" disabled={!ready} onclick={shoot}>
				{m.camera_shutter()}
			</button>
			<button type="button" class="btn" onclick={close}>{m.camera_done()}</button>
		</div>
	</div>
</dialog>

<style>
	dialog.camera {
		width: min(100vw - 1rem, 40rem);
		max-height: calc(100dvh - 1rem);
		padding: 1rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
	}
	dialog.camera::backdrop {
		background: rgb(0 0 0 / 0.6);
	}
	h2 {
		margin: 0;
	}
	video {
		width: 100%;
		max-height: 60dvh;
		border-radius: var(--radius);
		background: #000;
		transition: opacity 0.15s;
	}
	video.flash {
		opacity: 0.3;
	}
</style>
