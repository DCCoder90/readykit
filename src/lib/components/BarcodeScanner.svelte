<script lang="ts">
	/**
	 * Camera barcode/QR scanner: the browser's BarcodeDetector where it exists, otherwise the
	 * zxing-wasm ponyfill with its WASM file served by readykit itself (never a CDN). Also reads a
	 * code from a photo, which works without camera access (and without HTTPS).
	 */
	import { onDestroy } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';

	let { onDetect }: { onDetect: (code: string) => void } = $props();

	type Detector = { detect(source: ImageBitmapSource): Promise<{ rawValue: string }[]> };
	let video = $state<HTMLVideoElement>();
	let stream: MediaStream | null = null;
	let scanning = $state(false);
	/** a camera request is pending (the browser may be showing its permission prompt) */
	let starting = $state(false);
	let destroyed = false;
	let problem = $state<string | null>(null);
	let detectorPromise: Promise<Detector> | null = null;

	async function makeDetector(): Promise<Detector> {
		const Native = (globalThis as unknown as { BarcodeDetector?: new () => Detector })
			.BarcodeDetector;
		if (Native) {
			try {
				return new Native();
			} catch {
				// fall through to the ponyfill
			}
		}
		const [{ BarcodeDetector, prepareZXingModule }, wasm] = await Promise.all([
			import('barcode-detector/ponyfill'),
			import('zxing-wasm/reader/zxing_reader.wasm?url')
		]);
		prepareZXingModule({
			overrides: {
				locateFile: (path: string, prefix: string) =>
					path.endsWith('.wasm') ? wasm.default : prefix + path
			}
		});
		return new BarcodeDetector();
	}
	const detector = () => (detectorPromise ??= makeDetector());

	function stop() {
		scanning = false;
		stream?.getTracks().forEach((t) => t.stop());
		stream = null;
	}
	onDestroy(() => {
		destroyed = true;
		stop();
	});

	function found(codes: { rawValue: string }[]): boolean {
		const code = codes.find((c) => c.rawValue.trim())?.rawValue.trim();
		if (!code) return false;
		stop();
		onDetect(code);
		return true;
	}

	async function startCamera() {
		if (starting || scanning) return;
		problem = null;
		if (!navigator.mediaDevices?.getUserMedia) {
			problem = m.scan_no_camera();
			return;
		}
		starting = true;
		let s: MediaStream;
		try {
			s = await navigator.mediaDevices.getUserMedia({
				video: { facingMode: { ideal: 'environment' } },
				audio: false
			});
		} catch {
			problem = m.scan_camera_denied();
			return;
		} finally {
			starting = false;
		}
		// the page was left while the permission prompt was open: release the camera at once
		if (destroyed) {
			s.getTracks().forEach((t) => t.stop());
			return;
		}
		stream = s;
		scanning = true;
		if (!video) return;
		video.srcObject = stream;
		await video.play();
		const d = await detector();
		const tick = async () => {
			if (!scanning || !video) return;
			try {
				if (video.readyState >= 2 && found(await d.detect(video))) return;
			} catch {
				// a frame that cannot be read; try the next one
			}
			setTimeout(() => void tick(), 250);
		};
		void tick();
	}

	async function fromPhoto(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		problem = null;
		try {
			const bitmap = await createImageBitmap(file);
			if (!found(await (await detector()).detect(bitmap))) problem = m.scan_nothing_found();
		} catch {
			problem = m.scan_nothing_found();
		}
		input.value = '';
	}
</script>

<div class="stack" data-testid="scanner">
	<video bind:this={video} playsinline muted class="scan-video" hidden={!scanning}></video>
	<div class="row">
		{#if scanning}
			<button type="button" onclick={stop}>{m.scan_stop()}</button>
		{:else}
			<button type="button" class="primary" disabled={starting} onclick={() => void startCamera()}>
				{m.scan_start()}
			</button>
		{/if}
		<label class="btn">
			{m.scan_photo()}
			<input
				type="file"
				accept="image/*"
				capture="environment"
				class="visually-hidden"
				onchange={(e) => void fromPhoto(e)}
			/>
		</label>
	</div>
	{#if problem}<p class="warn" role="alert">{problem}</p>{/if}
</div>

<style>
	.scan-video {
		width: 100%;
		max-height: 60vh;
		border-radius: var(--radius);
		background: #000;
	}
</style>
