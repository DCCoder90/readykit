/**
 * CSV writing (RFC 4180): fields with a comma, quote, CR or LF are quoted and quotes doubled; rows
 * end with CRLF; the file starts with a UTF-8 BOM so spreadsheet apps read it as UTF-8.
 *
 * Formula-injection guard: a text cell that starts with = + - @ TAB or CR is prefixed with `'`,
 * so a spreadsheet shows it as text instead of evaluating it. Numbers are written raw (a negative
 * number stays a number), which is why numeric columns must be passed as numbers, not strings.
 */
export type CsvValue = string | number | boolean | null | undefined;

const RISKY = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;
/** A cell the formula guard prefixed with an apostrophe (see `csvField`). */
const GUARDED = /^'[=+\-@\t\r]/;

export const BOM = '\uFEFF';

/** One field, escaped. */
export function csvField(v: CsvValue): string {
	if (v === null || v === undefined) return '';
	if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
	if (typeof v === 'boolean') return v ? 'true' : 'false';
	let s = v;
	if (RISKY.test(s)) s = `'${s}`;
	return NEEDS_QUOTES.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/**
 * Reads CSV text (RFC 4180): a leading BOM is dropped, lines end in CRLF or LF, quoted fields may
 * hold commas, doubled quotes and line breaks. Fully empty lines are skipped. Undoes the export's
 * formula guard: a cell `'=…` (or `'+ '- '@`) reads back as `=…`, so an export round-trips.
 * Throws on an unterminated quote.
 */
export function parseCsv(text: string): string[][] {
	const src = text.startsWith(BOM) ? text.slice(1) : text;
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	const endField = () => {
		row.push(GUARDED.test(field) ? field.slice(1) : field);
		field = '';
	};
	const endRow = () => {
		endField();
		if (row.length > 1 || row[0] !== '') rows.push(row);
		row = [];
	};
	for (let i = 0; i < src.length; i++) {
		const c = src[i];
		if (quoted) {
			if (c !== '"') field += c;
			else if (src[i + 1] === '"') {
				field += '"';
				i++;
			} else quoted = false;
		} else if (c === '"' && field === '') quoted = true;
		else if (c === ',') endField();
		else if (c === '\n' || c === '\r') {
			if (c === '\r' && src[i + 1] === '\n') i++;
			endRow();
		} else field += c;
	}
	if (quoted) throw new Error('unterminated quoted field');
	if (field !== '' || row.length) endRow();
	return rows;
}

/** A whole file: BOM, header row, data rows, each line ending in CRLF. */
export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
	const line = (r: readonly CsvValue[]) => r.map(csvField).join(',') + '\r\n';
	return BOM + line(header) + rows.map(line).join('');
}

/**
 * `Content-Disposition: attachment` for a download name: an ASCII-only `filename` (anything else
 * becomes `-`) for old clients plus the full name as RFC 5987 `filename*`.
 */
export function attachment(filename: string): string {
	// eslint-disable-next-line no-control-regex -- control characters are exactly what is removed
	const clean = filename.replace(/[\u0000-\u001f\u007f/\\]+/g, '-').trim() || 'export.csv';
	const ascii = clean.replace(/[^\x20-\x7e]+/g, '-').replace(/["%;]/g, '-');
	const encoded = encodeURIComponent(clean).replace(
		/['()*]/g,
		(c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()
	);
	return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** A file-name-safe slug of free text (letters and digits of any script kept). */
export function fileSlug(text: string): string {
	return (
		text
			.normalize('NFKC')
			.replace(/[^\p{L}\p{N}]+/gu, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 60)
			.toLowerCase() || 'collection'
	);
}
