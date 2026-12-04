/**
 * Tag values shared by the tag input (browser) and `resolveTags` (server).
 *
 * A form posts one value per chosen tag: an existing tag's id, or `new:<name>` for a tag that
 * does not exist yet. Without JavaScript the form posts the names as comma-separated text
 * (`<field>_text`), which `splitTagText` turns into names.
 */
import { normalizeText } from './text.ts';

/** Longest tag name (the taxonomy form's limit). */
export const TAG_NAME_MAX = 80;
/** Most tags one request may create. */
export const MAX_NEW_TAGS = 30;
/** Prefix of a posted value that names a tag instead of giving its id. */
export const NEW_PREFIX = 'new:';

/** A tag name as stored: trimmed, inner whitespace collapsed to one space. */
export function cleanTagName(name: string): string {
	return name.trim().replace(/\s+/g, ' ');
}

/**
 * The key two names are "the same tag" by: case-, accent- and punctuation-insensitive
 * (`normalizeText`). A name of punctuation only keys on its lower-cased text.
 */
export function tagKey(name: string): string {
	const clean = cleanTagName(name);
	return normalizeText(clean) || clean.toLowerCase();
}

/** Comma-separated names → clean names, empty ones dropped, duplicates (by `tagKey`) removed. */
export function splitTagText(text: string | null | undefined): string[] {
	const out: string[] = [];
	const seen = new Set<string>();
	for (const part of (text ?? '').split(',')) {
		const name = cleanTagName(part);
		if (!name) continue;
		const key = tagKey(name);
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(name);
	}
	return out;
}

export type TagValue = { id: string } | { name: string };

/** A posted value: `new:<name>` → a name, anything else → an id; blanks → null. */
export function parseTagValue(value: string): TagValue | null {
	if (value.startsWith(NEW_PREFIX)) {
		const name = cleanTagName(value.slice(NEW_PREFIX.length));
		return name ? { name } : null;
	}
	const id = value.trim();
	return id ? { id } : null;
}

/** The posted value for a new tag name. */
export const newTagValue = (name: string): string => NEW_PREFIX + cleanTagName(name);

/**
 * Adds values to a chip list, skipping ones already there: the same id, or a new name with the
 * same key as a chosen new name or as a known tag already chosen.
 */
export function addTagValues(
	current: readonly string[],
	values: readonly string[],
	tags: readonly { id: string; name: string }[]
): string[] {
	const out = [...current];
	const keyOf = (v: string): string => {
		const p = parseTagValue(v);
		if (!p) return '';
		if ('name' in p) return 'k:' + tagKey(p.name);
		const t = tags.find((x) => x.id === p.id);
		return t ? 'k:' + tagKey(t.name) : 'i:' + p.id;
	};
	const keys = new Set(out.map(keyOf));
	for (const v of values) {
		const k = keyOf(v);
		if (!k || keys.has(k)) continue;
		keys.add(k);
		out.push(v);
	}
	return out;
}

/** A typed name as a value: the existing tag with the same key, else `new:<name>`. */
export function valueForName(name: string, tags: readonly { id: string; name: string }[]): string {
	const key = tagKey(name);
	const hit = tags.find((t) => tagKey(t.name) === key);
	return hit ? hit.id : newTagValue(name);
}
