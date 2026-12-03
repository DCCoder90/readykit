/**
 * Match rules: used by kit template lines and (phase 5) rule-based groups.
 * All given criteria must match. Tag and category are ids; name matching ignores case and accents.
 */
import { z } from 'zod';
import { normalizeText } from '../search/index.ts';
import type { Svc } from './context.ts';

const optId = z.preprocess(
	(v) => (v === '' || v === null ? undefined : v),
	z.string().trim().min(1).optional()
);

export const matchRule = z
	.object({
		tag: optId,
		category: optId,
		nameContains: z.preprocess(
			(v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
			z.string().trim().min(1).max(100).optional()
		)
	})
	.refine(
		(r) => !!(r.tag || r.category || r.nameContains),
		'choose at least one of tag, category or name'
	)
	.transform((r) => {
		const out: MatchRule = {};
		if (r.tag) out.tag = r.tag;
		if (r.category) out.category = r.category;
		if (r.nameContains) out.nameContains = r.nameContains;
		return out;
	});

export interface MatchRule {
	tag?: string;
	category?: string;
	nameContains?: string;
}

export interface Matchable {
	name: string;
	category_id: string | null;
	tagIds: string[];
}

export function matches(rule: MatchRule, item: Matchable): boolean {
	if (rule.tag && !item.tagIds.includes(rule.tag)) return false;
	if (rule.category && item.category_id !== rule.category) return false;
	if (
		rule.nameContains &&
		!normalizeText(item.name).includes(normalizeText(rule.nameContains).trim())
	)
		return false;
	return true;
}

/** Parse a stored rule (JSON text). Invalid JSON yields a rule that matches nothing. */
export function parseStoredRule(json: string | null): MatchRule | null {
	if (!json) return null;
	try {
		const r = matchRule.safeParse(JSON.parse(json));
		return r.success ? r.data : null;
	} catch {
		return null;
	}
}

/**
 * Match inputs for a set of items. Tags and categories in the trash do not count (they match
 * nothing until restored), consistent with validation rejecting them in new rules.
 */
export async function matchables<
	T extends { id: string; name: string; category_id: string | null }
>(svc: Svc, items: T[]): Promise<(T & Matchable)[]> {
	if (!items.length) return [];
	const ids = items.map((i) => i.id);
	const tags = await svc.db
		.selectFrom('item_tags as it')
		.innerJoin('tags as t', 't.id', 'it.tag_id')
		.select(['it.item_id', 'it.tag_id'])
		.where('it.item_id', 'in', ids)
		.where('t.deleted_at', 'is', null)
		.execute();
	const catIds = [...new Set(items.map((i) => i.category_id).filter((c): c is string => !!c))];
	const liveCats = new Set(
		catIds.length
			? (
					await svc.db
						.selectFrom('categories')
						.select('id')
						.where('id', 'in', catIds)
						.where('deleted_at', 'is', null)
						.execute()
				).map((c) => c.id)
			: []
	);
	return items.map((i) => ({
		...i,
		category_id: i.category_id && liveCats.has(i.category_id) ? i.category_id : null,
		tagIds: tags.filter((t) => t.item_id === i.id).map((t) => t.tag_id)
	}));
}
