/** Reads the template editor form (repeated line rows; blank rows are skipped). */
import { field } from './web.ts';
import { rows } from './forms.ts';

export function templateFromForm(fd: FormData) {
	const lines = rows(fd, {
		label: 'line_label',
		required_qty: 'line_qty',
		tag: 'line_tag',
		category: 'line_category',
		nameContains: 'line_name'
	})
		.filter((l) => l.label.trim() || l.nameContains.trim() || l.tag || l.category)
		.map((l) => ({
			label: l.label,
			required_qty: l.required_qty || '1',
			match: { tag: l.tag, category: l.category, nameContains: l.nameContains }
		}));
	return { name: field(fd, 'name'), description: field(fd, 'description'), lines };
}
