// Renders the PWA / home-screen PNG icons from static/icons/icon.svg (run after changing the SVG).
// Usage: node scripts/make-icons.js
import sharp from 'sharp';

const src = 'static/icons/icon.svg';
const out = [
	['static/icons/icon-192.png', 192, 0],
	['static/icons/icon-512.png', 512, 0],
	// maskable: the safe zone is the inner 80%, so pad the artwork
	['static/icons/icon-maskable-512.png', 512, 52],
	['static/icons/apple-touch-icon.png', 180, 0]
];
for (const [file, size, pad] of /** @type {[string, number, number][]} */ (out)) {
	const inner = size - 2 * pad;
	const art = await sharp(src).resize(inner, inner).png().toBuffer();
	await sharp({ create: { width: size, height: size, channels: 4, background: '#1f5f4a' } })
		.composite([{ input: art, top: pad, left: pad }])
		.png()
		.toFile(file);
	console.log(file);
}
