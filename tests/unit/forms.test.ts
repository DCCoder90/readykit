import { describe, expect, it } from 'vitest';
import { rows } from '#lib/server/forms.ts';
import { templateFromForm } from '#lib/server/template-form.ts';

const fd = (pairs: [string, string][]) => {
	const f = new FormData();
	for (const [k, v] of pairs) f.append(k, v);
	return f;
};

describe('form rows', () => {
	it('zips repeated fields', () => {
		expect(
			rows(
				fd([
					['a', '1'],
					['b', 'x'],
					['a', '2'],
					['b', 'y']
				]),
				{ one: 'a', two: 'b' }
			)
		).toEqual([
			{ one: '1', two: 'x' },
			{ one: '2', two: 'y' }
		]);
	});

	it('template lines are read by index, so a field missing from one line never shifts the others', () => {
		const t = templateFromForm(
			fd([
				['name', 'Kit'],
				['line_0_label', 'A'],
				['line_0_qty', '2'],
				['line_0_name', ''],
				// line 0's tag select submitted nothing (no matching option)
				['line_0_category', ''],
				['line_1_label', 'B'],
				['line_1_qty', ''],
				['line_1_name', 'b'],
				['line_1_tag', 'tag-y'],
				['line_1_category', ''],
				['line_2_label', ''],
				['line_2_qty', '1'],
				['line_2_name', ''],
				['line_2_tag', ''],
				['line_2_category', '']
			])
		);
		expect(t.lines).toEqual([
			{ label: 'A', required_qty: '2', match: { tag: '', category: '', nameContains: '' } },
			{ label: 'B', required_qty: '1', match: { tag: 'tag-y', category: '', nameContains: 'b' } }
		]);
	});
});
