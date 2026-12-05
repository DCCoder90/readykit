/**
 * Match rules. MatchRule (single criteria set) is used by kit template lines; GroupRule
 * (several conditions, all/any, with "is not") by rule-based groups.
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

function nameHas(name: string, text: string): boolean {
	return normalizeText(name).includes(normalizeText(text).trim());
}

export function matches(rule: MatchRule, item: Matchable): boolean {
	if (rule.tag && !item.tagIds.includes(rule.tag)) return false;
	if (rule.category && item.category_id !== rule.category) return false;
	if (rule.nameContains && !nameHas(item.name, rule.nameContains)) return false;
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

/*
 * Group rules (D-104): a list of conditions, each "is" or "is not", combined with all (AND) or
 * any (OR). Stored as JSON in groups.rule. The older single MatchRule shape ({tag, category,
 * nameContains}) is still accepted and read as "all" of its criteria, so groups saved before
 * 0.4.2 (and backups of them) keep working. Kit template lines keep the single MatchRule.
 *
 * Tags and categories in the trash count as absent (see matchables), so while one is in the
 * trash "is X" is false and "is not X" is true. Saving a group rejects references to them.
 */

export const CONDITION_FIELDS = ['tag', 'category', 'name'] as const;
export type ConditionField = (typeof CONDITION_FIELDS)[number];
export const MAX_CONDITIONS = 20;

export interface Condition {
	field: ConditionField;
	negate: boolean;
	value: string;
}

export interface GroupRule {
	mode: 'all' | 'any';
	conditions: Condition[];
}

const rawCondition = z.object({
	field: z.enum(CONDITION_FIELDS),
	negate: z.preprocess((v) => v === true || v === 'true' || v === 1 || v === '1', z.boolean()),
	value: z.preprocess((v) => (typeof v === 'string' ? v.trim() : v), z.string().max(100))
});

const newShape = z.object({
	mode: z.enum(['all', 'any']).default('all'),
	conditions: z.array(rawCondition).max(MAX_CONDITIONS * 2)
});

function fromLegacy(r: MatchRule): GroupRule {
	const conditions: Condition[] = [];
	if (r.tag) conditions.push({ field: 'tag', negate: false, value: r.tag });
	if (r.category) conditions.push({ field: 'category', negate: false, value: r.category });
	if (r.nameContains) conditions.push({ field: 'name', negate: false, value: r.nameContains });
	return { mode: 'all', conditions };
}

export const groupRule = z
	.unknown()
	.transform((v, ctx): GroupRule => {
		if (v && typeof v === 'object' && 'conditions' in v) {
			const r = newShape.safeParse(v);
			if (!r.success) {
				for (const issue of r.error.issues) ctx.addIssue({ ...issue, code: 'custom' });
				return z.NEVER;
			}
			const seen = new Set<string>();
			const conditions = r.data.conditions.filter((c) => {
				const key = `${c.field}|${c.negate}|${c.field === 'name' ? normalizeText(c.value) : c.value}`;
				if (!c.value || seen.has(key)) return false;
				seen.add(key);
				return true;
			});
			return { mode: r.data.mode, conditions };
		}
		const legacy = matchRule.safeParse(v ?? {});
		return legacy.success ? fromLegacy(legacy.data) : { mode: 'all', conditions: [] };
	})
	.refine((r) => r.conditions.length > 0, 'add at least one condition')
	.refine((r) => r.conditions.length <= MAX_CONDITIONS, `at most ${MAX_CONDITIONS} conditions`);

function holds(c: Condition, item: Matchable): boolean {
	const hit =
		c.field === 'tag'
			? item.tagIds.includes(c.value)
			: c.field === 'category'
				? item.category_id === c.value
				: nameHas(item.name, c.value);
	return c.negate ? !hit : hit;
}

export function matchesGroup(rule: GroupRule, item: Matchable): boolean {
	return rule.mode === 'any'
		? rule.conditions.some((c) => holds(c, item))
		: rule.conditions.every((c) => holds(c, item));
}

/** Parse a stored group rule (either shape). Invalid JSON yields null (matches nothing). */
export function parseStoredGroupRule(json: string | null): GroupRule | null {
	if (!json) return null;
	try {
		const r = groupRule.safeParse(JSON.parse(json));
		return r.success ? r.data : null;
	} catch {
		return null;
	}
}
