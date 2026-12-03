/**
 * Browser-side upload preparation (PLAN › Images):
 *  - iPhone HEIC/HEIF photos are converted to JPEG in the browser (heic-to, loaded on demand)
 *  - large photos are downscaled so the long edge is at most MAX_EDGE pixels
 * The server never receives HEIC.
 */
export const MAX_EDGE = 2048;

const HEIC_BRANDS = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'];

/** HEIC by declared type, extension, or the ISO-BMFF `ftyp` brand in the first bytes. */
export async function isHeicFile(file: File): Promise<boolean> {
	if (/^image\/hei[cf]/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) return true;
	const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
	const ftyp = String.fromCharCode(...head.slice(4, 8));
	const brand = String.fromCharCode(...head.slice(8, 12));
	return ftyp === 'ftyp' && HEIC_BRANDS.includes(brand);
}

async function downscale(blob: Blob, type: string): Promise<Blob> {
	const bitmap = await createImageBitmap(blob);
	const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
	if (scale === 1) {
		bitmap.close();
		return blob;
	}
	const w = Math.round(bitmap.width * scale);
	const h = Math.round(bitmap.height * scale);
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d');
	if (!ctx) return blob;
	ctx.drawImage(bitmap, 0, 0, w, h);
	bitmap.close();
	const out = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85)
	);
	return out ?? blob;
}

export async function prepareUpload(file: File): Promise<File> {
	let blob: Blob = file;
	let name = file.name;
	let type = file.type;
	if (await isHeicFile(file)) {
		const { heicTo } = await import('heic-to');
		blob = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.9 });
		name = name.replace(/\.(heic|heif)$/i, '') + '.jpg';
		type = 'image/jpeg';
	}
	if (/^image\/(jpeg|png|webp)$/.test(type)) {
		blob = await downscale(blob, type);
		if (blob.type && blob.type !== type) {
			type = blob.type;
			if (type === 'image/jpeg' && !/\.jpe?g$/i.test(name))
				name = name.replace(/\.[^.]+$/, '') + '.jpg';
		}
	}
	return new File([blob], name, { type });
}
