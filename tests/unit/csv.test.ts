import { describe, expect, it } from 'vitest';
import { attachment, BOM, csvField, fileSlug, toCsv } from '../../src/lib/server/csv.ts';

describe('csv', () => {
	it('quotes per RFC 4180', () => {
		expect(csvField('plain')).toBe('plain');
		expect(csvField('a,b')).toBe('"a,b"');
		expect(csvField('say "hi"')).toBe('"say ""hi"""');
		expect(csvField('two\nlines')).toBe('"two\nlines"');
		expect(csvField('cr\r')).toBe('"cr\r"');
		expect(csvField('')).toBe('');
		expect(csvField(null)).toBe('');
		expect(csvField(undefined)).toBe('');
		expect(csvField(true)).toBe('true');
	});

	it('guards text that a spreadsheet would run as a formula', () => {
		expect(csvField('=cmd|"/c calc"!A1')).toBe(`"'=cmd|""/c calc""!A1"`);
		expect(csvField('+1')).toBe("'+1");
		expect(csvField('-2')).toBe("'-2");
		expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)");
		expect(csvField('\tx')).toBe("'\tx");
		expect(csvField('\rx')).toBe(`"'\rx"`);
		expect(csvField('a=b')).toBe('a=b');
	});

	it('writes numbers raw', () => {
		expect(csvField(-2.5)).toBe('-2.5');
		expect(csvField(0)).toBe('0');
		expect(csvField(Number.NaN)).toBe('');
	});

	it('a file has a BOM and CRLF line ends', () => {
		const out = toCsv(
			['id', 'name'],
			[
				['1', 'Rice, white'],
				['2', null]
			]
		);
		expect(out).toBe(`${BOM}id,name\r\n1,"Rice, white"\r\n2,\r\n`);
		expect(toCsv(['a'], [])).toBe(`${BOM}a\r\n`);
	});

	it('download names are sanitised', () => {
		expect(attachment('items.csv')).toBe(
			`attachment; filename="items.csv"; filename*=UTF-8''items.csv`
		);
		const h = attachment('Café "quoted"; x\r\n/..\\.csv');
		expect(h).not.toMatch(/[\r\n]/);
		expect(h).toContain('filename="Caf- -quoted-- x-..-.csv";');
		expect(h).toContain("filename*=UTF-8''Caf%C3%A9");
		expect(fileSlug('Lake House №2 / Ünder')).toBe('lake-house-no2-ünder');
		expect(fileSlug('***')).toBe('collection');
	});
});
