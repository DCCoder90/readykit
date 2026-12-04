/** Any form/JSON value as display text: null/undefined -> '', objects -> JSON. */
export function toText(v: unknown): string {
	if (v === null || v === undefined) return '';
	if (typeof v === 'string') return v;
	if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') return String(v);
	return JSON.stringify(v);
}

/**
 * Search normalisation shared by the server (both search engines) and the browser (the command
 * palette's page filter): lower-case, diacritics stripped, punctuation -> spaces.
 */
export function normalizeText(s: string): string {
	return s
		.normalize('NFKD')
		.replace(/\p{M}+/gu, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
}

/** The query's words (at most 12), normalised. */
export function queryTokens(query: string): string[] {
	return normalizeText(query).split(' ').filter(Boolean).slice(0, 12);
}

/** Whether every token is a prefix of some word of `text` (the search engines' AND/prefix rule). */
export function matchesTokens(text: string, tokens: readonly string[]): boolean {
	if (!tokens.length) return true;
	const words = normalizeText(text).split(' ');
	return tokens.every((t) => words.some((w) => w.startsWith(t)));
}
