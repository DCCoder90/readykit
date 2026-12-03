import sharp from 'sharp';

/** A real JPEG of the given size (noisy, so its size grows with its dimensions). */
export async function makeJpeg(width = 800, height = 600): Promise<Uint8Array> {
	const raw = Buffer.alloc(width * height * 3);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			const i = (y * width + x) * 3;
			// pseudo-random noise so the JPEG does not compress to almost nothing
			const v = (Math.imul((x * 73856093) ^ (y * 19349663), 2654435761) >>> 0) % 256;
			raw[i] = v;
			raw[i + 1] = (v * 7) % 256;
			raw[i + 2] = (x + y) % 256;
		}
	return new Uint8Array(
		await sharp(raw, { raw: { width, height, channels: 3 } })
			.jpeg({ quality: 80 })
			.toBuffer()
	);
}

export async function makePng(width = 64, height = 64): Promise<Uint8Array> {
	return new Uint8Array(
		await sharp({
			create: { width, height, channels: 4, background: { r: 200, g: 80, b: 40, alpha: 1 } }
		})
			.png()
			.toBuffer()
	);
}

/** Minimal valid PDF. */
export const PDF = new TextEncoder().encode(
	'%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 10 10]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'
);
