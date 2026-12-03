import { z } from 'zod';
import { AppError } from '../errors.ts';
import { isIsoDate } from './time.ts';

/** Parse input with a zod schema, converting failures to a `validation` AppError. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
	const r = schema.safeParse(input);
	if (!r.success) {
		throw new AppError(
			'validation',
			'invalid input',
			r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
		);
	}
	return r.data;
}

const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

/** Optional trimmed text: '' -> null. */
export const optText = (max = 5000) =>
	z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());
export const reqText = (max = 200) => z.string().trim().min(1).max(max);
export const isoDate = z.string().refine(isIsoDate, 'must be a YYYY-MM-DD date');
export const optDate = z.preprocess(emptyToNull, isoDate.nullable().optional());
/** Decimal number; accepts numeric strings from forms. */
export const decimal = z.preprocess(
	(v) => (typeof v === 'string' ? (v.trim() === '' ? undefined : Number(v.replace(',', '.'))) : v),
	z.number().finite()
);
export const optDecimal = z.preprocess(
	(v) => (v === '' || v === null ? null : typeof v === 'string' ? Number(v.replace(',', '.')) : v),
	z.number().finite().nullable().optional()
);
export const optInt = z.preprocess(
	(v) => (v === '' || v === null ? null : typeof v === 'string' ? Number(v) : v),
	z.number().int().nullable().optional()
);
export const boolish = z.preprocess(
	(v) => v === true || v === 1 || v === '1' || v === 'true' || v === 'on',
	z.boolean()
);
export const optId = z.preprocess(emptyToNull, z.string().min(1).max(64).nullable().optional());
