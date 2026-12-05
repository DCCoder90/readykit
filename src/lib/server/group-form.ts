/** Reads the group form. */
import { MAX_CONDITIONS, type Condition } from './services/match.ts';
import { field } from './web.ts';

/** One select per condition row: the field and "is" / "is not" together. */
export const CONDITION_KINDS = [
	'tag',
	'tag_not',
	'category',
	'category_not',
	'name',
	'name_not'
] as const;
export type ConditionKind = (typeof CONDITION_KINDS)[number];

/**
 * Rows are numbered `rule_kind_<i>` with the value in `rule_tag_<i>`, `rule_category_<i>` or
 * `rule_name_<i>` (all three are posted without JavaScript; the kind picks one). Rows without a
 * value are skipped.
 */
export function conditionsFromForm(fd: FormData): Condition[] {
	const out: Condition[] = [];
	for (let i = 0; i < MAX_CONDITIONS * 2; i++) {
		const kind = field(fd, `rule_kind_${i}`) as ConditionKind;
		if (!CONDITION_KINDS.includes(kind)) continue;
		const [f, not] = kind.split('_') as [Condition['field'], string | undefined];
		const value = field(fd, `rule_${f}_${i}`).trim();
		if (value) out.push({ field: f, negate: not === 'not', value });
	}
	return out;
}

export function groupFromForm(fd: FormData) {
	return {
		name: field(fd, 'name'),
		description: field(fd, 'description'),
		display_unit: field(fd, 'display_unit'),
		membership: field(fd, 'membership'),
		rule: {
			mode: field(fd, 'rule_mode') === 'any' ? 'any' : 'all',
			conditions: conditionsFromForm(fd)
		},
		target_amount: field(fd, 'target_amount'),
		daily_need: field(fd, 'daily_need'),
		pinned: field(fd, 'pinned')
	};
}
