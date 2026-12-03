/** Reads the group form. */
import { field } from './web.ts';

export function groupFromForm(fd: FormData) {
	return {
		name: field(fd, 'name'),
		description: field(fd, 'description'),
		display_unit: field(fd, 'display_unit'),
		membership: field(fd, 'membership'),
		rule: {
			tag: field(fd, 'rule_tag'),
			category: field(fd, 'rule_category'),
			nameContains: field(fd, 'rule_name')
		},
		target_amount: field(fd, 'target_amount'),
		daily_need: field(fd, 'daily_need'),
		pinned: field(fd, 'pinned')
	};
}
