/**
 * Inline SVG icons (24×24 viewBox, stroked with currentColor). Rendered by Icon.svelte; no icon
 * font, no CDN, nothing fetched at runtime.
 *
 * The shapes are adapted from Lucide (https://lucide.dev), used under the ISC License:
 *
 *   ISC License
 *   Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT).
 *   All other copyright (c) for Lucide are held by Lucide Contributors 2022.
 *
 *   Permission to use, copy, modify, and/or distribute this software for any purpose with or
 *   without fee is hereby granted, provided that the above copyright notice and this permission
 *   notice appear in all copies.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS
 *   SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE
 *   AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
 *   WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT,
 *   NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
 *   PERFORMANCE OF THIS SOFTWARE.
 */

/** One SVG child element: its tag and attributes. */
export type IconShape =
	| ['path', { d: string; fill?: string }]
	| ['circle', { cx: number; cy: number; r: number; fill?: string }]
	| ['rect', { x: number; y: number; width: number; height: number; rx?: number }];

const p = (d: string): IconShape => ['path', { d }];
const c = (cx: number, cy: number, r: number, fill?: string): IconShape => [
	'circle',
	fill ? { cx, cy, r, fill } : { cx, cy, r }
];
const r = (x: number, y: number, width: number, height: number, rx = 1): IconShape => [
	'rect',
	{ x, y, width, height, rx }
];

export const ICONS = {
	brand: [
		p(
			'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z'
		),
		p('m9 12 2 2 4-4')
	],
	home: [
		p('M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8'),
		p(
			'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'
		)
	],
	items: [
		p(
			'M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z'
		),
		p('M12 22V12'),
		p('m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7'),
		p('m7.5 4.27 9 5.15')
	],
	locations: [
		p(
			'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0'
		),
		c(12, 10, 3)
	],
	scan: [
		p('M3 7V5a2 2 0 0 1 2-2h2'),
		p('M17 3h2a2 2 0 0 1 2 2v2'),
		p('M21 17v2a2 2 0 0 1-2 2h-2'),
		p('M7 21H5a2 2 0 0 1-2-2v-2'),
		p('M7 12h10')
	],
	shopping: [
		c(8, 21, 1),
		c(19, 21, 1),
		p('M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12')
	],
	groups: [
		p(
			'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z'
		),
		p('M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12'),
		p('M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17')
	],
	kits: [
		p('M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z'),
		p('M8 10h8'),
		p('M8 18h8'),
		p('M8 22v-6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v6'),
		p('M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2')
	],
	inspections: [
		r(8, 2, 8, 4),
		p('M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2'),
		p('m9 14 2 2 4-4')
	],
	templates: [r(8, 8, 14, 14, 2), p('M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2')],
	taxonomy: [
		p(
			'M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z'
		),
		c(7.5, 7.5, 0.5, 'currentColor')
	],
	labels: [
		r(3, 3, 5, 5),
		r(16, 3, 5, 5),
		r(3, 16, 5, 5),
		p('M21 16h-3a2 2 0 0 0-2 2v3'),
		p('M21 21v.01'),
		p('M12 7v3a2 2 0 0 1-2 2H7'),
		p('M3 12h.01'),
		p('M12 3h.01'),
		p('M12 16v.01'),
		p('M16 12h1'),
		p('M21 12v.01'),
		p('M12 21v-1')
	],
	history: [
		p('M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'),
		p('M3 3v5h5'),
		p('M12 7v5l4 2')
	],
	trash: [
		p('M3 6h18'),
		p('M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6'),
		p('M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2'),
		p('M10 11v6'),
		p('M14 11v6')
	],
	collection: [r(2, 3, 20, 5), p('M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8'), p('M10 12h4')],
	settings: [p('M20 7h-9'), p('M14 17H5'), c(17, 17, 3), c(7, 7, 3)],
	user: [c(12, 12, 10), c(12, 10, 3), p('M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662')],
	appearance: [
		p(
			'M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z'
		),
		c(13.5, 6.5, 0.5, 'currentColor'),
		c(17.5, 10.5, 0.5, 'currentColor'),
		c(6.5, 12.5, 0.5, 'currentColor'),
		c(8.5, 7.5, 0.5, 'currentColor')
	],
	admin: [
		p(
			'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z'
		)
	],
	more: [r(3, 3, 7, 7), r(14, 3, 7, 7), r(14, 14, 7, 7), r(3, 14, 7, 7)],
	search: [c(11, 11, 8), p('m21 21-4.3-4.3')],
	plus: [p('M5 12h14'), p('M12 5v14')],
	sun: [
		c(12, 12, 4),
		p('M12 2v2'),
		p('M12 20v2'),
		p('m4.93 4.93 1.41 1.41'),
		p('m17.66 17.66 1.41 1.41'),
		p('M2 12h2'),
		p('M20 12h2'),
		p('m6.34 17.66-1.41 1.41'),
		p('m19.07 4.93-1.41 1.41')
	],
	moon: [p('M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z')],
	up: [p('m18 15-6-6-6 6')],
	down: [p('m6 9 6 6 6-6')],
	pin: [
		p('M12 17v5'),
		p(
			'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z'
		)
	],
	folder: [
		p(
			'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'
		)
	],
	barcode: [p('M3 5v14'), p('M8 5v14'), p('M12 5v14'), p('M17 5v14'), p('M21 5v14')],
	enter: [p('M20 4v7a4 4 0 0 1-4 4H4'), p('m9 10-5 5 5 5')],
	close: [p('M18 6 6 18'), p('m6 6 12 12')],
	arrow: [p('M5 12h14'), p('m12 5 7 7-7 7')],
	offline: [
		p('M12 20h.01'),
		p('M8.5 16.429a5 5 0 0 1 7 0'),
		p('M5 12.859a10 10 0 0 1 5.17-2.69'),
		p('M19 12.859a10 10 0 0 0-2.007-1.523'),
		p('M2 8.82a15 15 0 0 1 4.177-2.643'),
		p('M22 8.82a15 15 0 0 0-11.288-3.764'),
		p('m2 2 20 20')
	],
	view: [p('m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z')],
	logout: [p('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4'), p('m16 17 5-5-5-5'), p('M21 12H9')],
	newCollection: [
		p('M12 10v6'),
		p('M9 13h6'),
		p(
			'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'
		)
	]
} satisfies Record<string, IconShape[]>;

export type IconName = keyof typeof ICONS;
