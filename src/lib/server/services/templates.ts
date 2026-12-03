/** Kit templates: required-contents checklists ("Kid go bag": flashlight ×1, water ×4 …). */
import { z } from 'zod';
import type { Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { assertRead, assertWrite, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { matchRule, parseStoredRule, type MatchRule } from './match.ts';
import { assertCategory, assertTags } from './taxonomy.ts';
import { decimal, optText, parse, reqText } from './validate.ts';

const lineInput = z.object({
	label: reqText(200),
	required_qty: decimal.refine((n) => n > 0, 'must be more than 0'),
	match: matchRule
});

export const templateInput = z.object({
	name: reqText(200),
	description: optText(2000),
	lines: z.array(lineInput).max(200).default([])
});

export interface TemplateLine extends Omit<Row<'kit_template_lines'>, 'match'> {
	match: MatchRule | null;
}
export interface Template extends Row<'kit_templates'> {
	lines: TemplateLine[];
}

async function validateRules(svc: Svc, access: Access, lines: { match: MatchRule }[]) {
	for (const l of lines) {
		if (l.match.tag) await assertTags(svc, access, [l.match.tag]);
		if (l.match.category) await assertCategory(svc, access, l.match.category);
	}
}

async function linesOf(svc: Svc, templateId: string): Promise<TemplateLine[]> {
	const rows = await svc.db
		.selectFrom('kit_template_lines')
		.selectAll()
		.where('template_id', '=', templateId)
		.where('deleted_at', 'is', null)
		.orderBy('sort_order')
		.execute();
	return rows.map((r) => ({ ...r, match: parseStoredRule(r.match) }));
}

export async function getTemplate(svc: Svc, access: Access, id: string): Promise<Template> {
	assertRead(access);
	const t = await svc.db
		.selectFrom('kit_templates')
		.selectAll()
		.where('id', '=', id)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.executeTakeFirst();
	if (!t) throw new AppError('not_found', 'kit template not found');
	return { ...t, lines: await linesOf(svc, id) };
}

export async function listTemplates(
	svc: Svc,
	access: Access
): Promise<(Row<'kit_templates'> & { line_count: number; kit_count: number })[]> {
	assertRead(access);
	const rows = await svc.db
		.selectFrom('kit_templates')
		.selectAll()
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.orderBy('name')
		.execute();
	const out = [];
	for (const r of rows) {
		const lines = await svc.db
			.selectFrom('kit_template_lines')
			.select((eb) => eb.fn.countAll<number>().as('n'))
			.where('template_id', '=', r.id)
			.where('deleted_at', 'is', null)
			.executeTakeFirstOrThrow();
		const kits = await svc.db
			.selectFrom('items')
			.select((eb) => eb.fn.countAll<number>().as('n'))
			.where('kit_template_id', '=', r.id)
			.where('deleted_at', 'is', null)
			.executeTakeFirstOrThrow();
		out.push({ ...r, line_count: Number(lines.n), kit_count: Number(kits.n) });
	}
	return out;
}

async function writeLines(
	svc: Svc,
	access: Access,
	templateId: string,
	lines: z.infer<typeof lineInput>[]
) {
	await svc.db.deleteFrom('kit_template_lines').where('template_id', '=', templateId).execute();
	const now = nowIso(svc);
	let i = 0;
	for (const l of lines) {
		await svc.db
			.insertInto('kit_template_lines')
			.values({
				id: newId(),
				collection_id: access.collectionId,
				template_id: templateId,
				label: l.label,
				required_qty: l.required_qty,
				match: JSON.stringify(l.match),
				sort_order: i++,
				created_at: now,
				updated_at: now,
				deleted_at: null
			})
			.execute();
	}
}

export async function createTemplate(svc: Svc, access: Access, raw: unknown): Promise<Template> {
	assertWrite(access);
	const data = parse(templateInput, raw);
	return tx(svc, async (s) => {
		await validateRules(s, access, data.lines);
		const now = nowIso(s);
		const id = newId();
		await s.db
			.insertInto('kit_templates')
			.values({
				id,
				collection_id: access.collectionId,
				name: data.name,
				description: data.description ?? null,
				created_at: now,
				updated_at: now,
				deleted_at: null
			})
			.execute();
		await writeLines(s, access, id, data.lines);
		const after = await getTemplate(s, access, id);
		await recordHistory(s, access, 'kit_template', id, 'create', null, after);
		return after;
	});
}

export async function updateTemplate(
	svc: Svc,
	access: Access,
	id: string,
	raw: unknown
): Promise<Template> {
	assertWrite(access);
	const data = parse(templateInput, raw);
	return tx(svc, async (s) => {
		const before = await getTemplate(s, access, id);
		await validateRules(s, access, data.lines);
		await s.db
			.updateTable('kit_templates')
			.set({ name: data.name, description: data.description ?? null, updated_at: nowIso(s) })
			.where('id', '=', id)
			.execute();
		await writeLines(s, access, id, data.lines);
		const after = await getTemplate(s, access, id);
		await recordHistory(s, access, 'kit_template', id, 'update', before, after);
		return after;
	});
}

export async function deleteTemplate(svc: Svc, access: Access, id: string): Promise<void> {
	assertWrite(access);
	await tx(svc, async (s) => {
		const before = await getTemplate(s, access, id);
		const now = nowIso(s);
		await s.db
			.updateTable('kit_templates')
			.set({ deleted_at: now, updated_at: now })
			.where('id', '=', id)
			.execute();
		await recordHistory(s, access, 'kit_template', id, 'delete', before, {
			...before,
			deleted_at: now
		});
	});
}
