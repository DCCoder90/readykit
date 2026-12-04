/**
 * Quick search for the command palette (Ctrl+K): items and kits through the search engine (an
 * exact barcode first), plus locations, kit templates, groups, categories and tags matched by name
 * in JS with the engines' own normalisation and AND/prefix rule, so SQLite and Postgres agree.
 */
import { PALETTE_MAX_Q, type PaletteHit, type PaletteKind } from '../../palette.ts';
import { matchesTokens, normalizeText, queryTokens } from '../../text.ts';
import { findByCode } from './barcodes.ts';
import { assertRead, type Access, type Svc } from './context.ts';
import { searchItemIds } from './search.ts';

export { PALETTE_MAX_Q, type PaletteHit } from '../../palette.ts';

/** Named matches shown per kind (locations, templates, …). */
const PER_KIND = 5;

type NamedTable = 'locations' | 'kit_templates' | 'groups' | 'categories' | 'tags';

/** Best first: the name starts with the whole query, then shorter names, then A–Z. */
function rank<T extends { name: string }>(rows: T[], query: string): T[] {
	const q = normalizeText(query);
	const key = (r: T) => (normalizeText(r.name).startsWith(q) ? 0 : 1);
	return rows.sort(
		(a, b) =>
			key(a) - key(b) ||
			a.name.length - b.name.length ||
			a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) ||
			a.name.localeCompare(b.name)
	);
}

export async function quickSearch(
	svc: Svc,
	access: Access,
	q: string,
	limit = 8
): Promise<PaletteHit[]> {
	assertRead(access);
	const text = q.trim().slice(0, PALETTE_MAX_Q);
	const tokens = queryTokens(text);
	if (!tokens.length) return [];
	const base = `/c/${access.collectionId}`;

	// items and kits: an exact barcode first, then the search engine's order
	const byCode = await findByCode(svc, access, text);
	const codeIds = new Set(byCode.map((r) => r.id));
	const found = await searchItemIds(svc, access, text, limit);
	const ids = [...new Set([...codeIds, ...found])].slice(0, limit);
	const rows = ids.length
		? await svc.db
				.selectFrom('items as i')
				.leftJoin('locations as l', (j) =>
					j.onRef('l.id', '=', 'i.location_id').on('l.deleted_at', 'is', null)
				)
				.select(['i.id', 'i.name', 'i.is_kit', 'l.name as location'])
				.where('i.id', 'in', ids)
				.where('i.collection_id', '=', access.collectionId)
				.where('i.deleted_at', 'is', null)
				.execute()
		: [];
	const byId = new Map(rows.map((r) => [r.id, r]));
	const hits: PaletteHit[] = [];
	for (const id of ids) {
		const r = byId.get(id);
		if (!r) continue;
		hits.push({
			kind: r.is_kit ? 'kit' : 'item',
			id: r.id,
			name: r.name,
			detail: r.location,
			href: `${base}/items/${r.id}`,
			...(codeIds.has(r.id) ? { barcode: true as const } : {})
		});
	}

	// everything else by name, in JS
	const named = async (table: NamedTable) =>
		rank(
			(
				await svc.db
					.selectFrom(table)
					.select(['id', 'name'])
					.where('collection_id', '=', access.collectionId)
					.where('deleted_at', 'is', null)
					.execute()
			).filter((r) => matchesTokens(r.name, tokens)),
			text
		).slice(0, PER_KIND);

	const locations = await svc.db
		.selectFrom('locations as l')
		.leftJoin('locations as p', (j) =>
			j.onRef('p.id', '=', 'l.parent_id').on('p.deleted_at', 'is', null)
		)
		.select(['l.id', 'l.name', 'p.name as parent'])
		.where('l.collection_id', '=', access.collectionId)
		.where('l.deleted_at', 'is', null)
		.execute();
	for (const l of rank(
		locations.filter((r) => matchesTokens(r.name, tokens)),
		text
	).slice(0, PER_KIND))
		hits.push({
			kind: 'location',
			id: l.id,
			name: l.name,
			detail: l.parent,
			href: `${base}/locations/${l.id}`
		});

	const more: [NamedTable, PaletteKind, (id: string) => string][] = [
		['kit_templates', 'template', (id) => `${base}/templates/${id}`],
		['groups', 'group', (id) => `${base}/groups/${id}`],
		['categories', 'category', (id) => `${base}/items?category=${id}`],
		['tags', 'tag', (id) => `${base}/items?tag=${id}`]
	];
	for (const [table, kind, href] of more)
		for (const r of await named(table))
			hits.push({ kind, id: r.id, name: r.name, detail: null, href: href(r.id) });

	return hits;
}
