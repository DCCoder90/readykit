/**
 * Reads the template editor form. Fields are named per line (`line_<n>_label`, …) so a field that a
 * browser leaves out (e.g. a select with no matching option) never shifts values between lines.
 * Blank lines are skipped.
 */
import { field } from './web.ts';

const MAX_LINES = 500;

export function templateFromForm(fd: FormData) {
	const lines = [];
	for (let i = 0; i < MAX_LINES && fd.has(`line_${i}_label`); i++) {
		const f = (k: string) => field(fd, `line_${i}_${k}`);
		const l = {
			label: f('label'),
			qty: f('qty'),
			tag: f('tag'),
			category: f('category'),
			name: f('name')
		};
		if (!(l.label.trim() || l.name.trim() || l.tag || l.category)) continue;
		lines.push({
			label: l.label,
			required_qty: l.qty || '1',
			match: { tag: l.tag, category: l.category, nameContains: l.name }
		});
	}
	return { name: field(fd, 'name'), description: field(fd, 'description'), lines };
}
