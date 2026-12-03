/** Helpers for forms with repeated row fields (no JS needed). */

/** Zips repeated fields into rows: rows(fd, { batch_id: 'batch_id', quantity: 'batch_qty' }). */
export function rows<K extends string>(
	fd: FormData,
	fields: Record<K, string>
): Record<K, string>[] {
	const cols = Object.entries(fields) as [K, string][];
	const values = cols.map(([, name]) =>
		fd.getAll(name).map((v) => (typeof v === 'string' ? v : ''))
	);
	const n = Math.max(0, ...values.map((v) => v.length));
	const out: Record<K, string>[] = [];
	for (let i = 0; i < n; i++) {
		const row = {} as Record<K, string>;
		cols.forEach(([key], c) => (row[key] = values[c][i] ?? ''));
		out.push(row);
	}
	return out;
}
