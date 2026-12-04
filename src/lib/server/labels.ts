/**
 * QR label sheet (PLAN › Settings: "QR label sheet PDF"): one label per location with a QR code for
 * `<APP_URL>/l/<label_slug>`, the location name and its path. 2 × 5 labels per page on Letter or
 * A4, with light cut lines. Standard PDF fonts only cover Latin text (D-79).
 */
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export type Paper = 'letter' | 'a4';
export interface Label {
	url: string;
	title: string;
	subtitle: string;
}

const PAPER: Record<Paper, [number, number]> = { letter: [612, 792], a4: [595.28, 841.89] };
const MARGIN = 36;
export const COLS = 2;
export const ROWS = 5;

export interface Cell {
	page: number;
	x: number;
	y: number;
	w: number;
	h: number;
}

/** Where each label goes. */
export function layout(count: number, paper: Paper): Cell[] {
	const [W, H] = PAPER[paper];
	const w = (W - 2 * MARGIN) / COLS;
	const h = (H - 2 * MARGIN) / ROWS;
	return Array.from({ length: count }, (_, i) => {
		const onPage = i % (COLS * ROWS);
		return {
			page: Math.floor(i / (COLS * ROWS)),
			x: MARGIN + (onPage % COLS) * w,
			y: MARGIN + Math.floor(onPage / COLS) * h,
			w,
			h
		};
	});
}

/** PNG of a QR code (error correction M), as embedded on the sheet. */
export function qrPng(url: string): Promise<Buffer> {
	return QRCode.toBuffer(url, { errorCorrectionLevel: 'M', margin: 1, width: 512 });
}

/** Standard PDF fonts are WinAnsi only: characters outside it would print as garbage. */
export function pdfSafe(s: string): string {
	const ok = /[\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2026]/;
	return [...s.normalize('NFC')].map((ch) => (ok.test(ch) ? ch : '?')).join('');
}

export async function renderLabelSheet(
	labels: Label[],
	opts: { paper: Paper; title: string; compress?: boolean }
): Promise<Buffer> {
	const doc = new PDFDocument({
		size: opts.paper === 'a4' ? 'A4' : 'LETTER',
		margin: 0,
		autoFirstPage: false,
		compress: opts.compress ?? true,
		info: { Title: pdfSafe(opts.title), Producer: 'readykit', Creator: 'readykit' }
	});
	const chunks: Buffer[] = [];
	doc.on('data', (c: Buffer) => chunks.push(c));
	const done = new Promise<Buffer>((resolve) =>
		doc.on('end', () => resolve(Buffer.concat(chunks)))
	);

	const cells = layout(labels.length, opts.paper);
	if (!labels.length) doc.addPage();
	let page = -1;
	for (let i = 0; i < labels.length; i++) {
		const c = cells[i];
		const l = labels[i];
		if (c.page !== page) {
			doc.addPage();
			page = c.page;
		}
		doc
			.save()
			.lineWidth(0.5)
			.dash(3, { space: 3 })
			.strokeColor('#bbbbbb')
			.rect(c.x, c.y, c.w, c.h)
			.stroke()
			.restore();
		const pad = 8;
		const qr = c.h - 2 * pad;
		doc.image(await qrPng(l.url), c.x + pad, c.y + pad, { width: qr, height: qr });
		const tx = c.x + pad * 2 + qr;
		const tw = c.w - (tx - c.x) - pad;
		doc
			.fillColor('#000000')
			.font('Helvetica-Bold')
			.fontSize(14)
			.text(pdfSafe(l.title), tx, c.y + pad + 4, { width: tw, height: 52, ellipsis: true });
		doc
			.font('Helvetica')
			.fontSize(8)
			.fillColor('#444444')
			.text(pdfSafe(l.subtitle), tx, c.y + pad + 60, { width: tw, height: 34, ellipsis: true });
		doc
			.fontSize(6)
			.fillColor('#777777')
			.text(pdfSafe(l.url), tx, c.y + c.h - pad - 14, { width: tw, height: 14, ellipsis: true });
	}
	doc.end();
	return done;
}

/** Labels for the chosen locations (all when `ids` is empty), in tree order, with their paths. */
export function locationLabels(
	tree: { id: string; name: string; parent_id: string | null; label_slug: string }[],
	ids: string[],
	appUrl: string
): Label[] {
	const byId = new Map(tree.map((l) => [l.id, l]));
	const path = (id: string | null): string[] => {
		const out: string[] = [];
		const seen = new Set<string>();
		for (
			let p = id ? byId.get(id) : undefined;
			p && !seen.has(p.id);
			p = p.parent_id ? byId.get(p.parent_id) : undefined
		) {
			seen.add(p.id);
			out.unshift(p.name);
		}
		return out;
	};
	const wanted = new Set(ids);
	return tree
		.filter((l) => !wanted.size || wanted.has(l.id))
		.map((l) => ({
			url: `${appUrl}/l/${l.label_slug}`,
			title: l.name,
			subtitle: path(l.parent_id).join(' › ')
		}));
}
