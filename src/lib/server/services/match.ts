/**
 * Match rules: used by kit template lines and (phase 5) rule-based groups.
 * All given criteria must match. Tag and category are ids; name matching ignores case and accents.
 */
import { z } from 'zod';
import { normalizeText } from '../search/index.ts';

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
