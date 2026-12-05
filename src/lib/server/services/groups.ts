/**
 * Groups: totals across separate items ("drinking water", in gal), with optional target and daily need.
 * PLAN › Rules › Groups. Groups never contain other groups.
 */
import { z } from 'zod';
import type { Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { assertRead, assertWrite, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { getItem, quantities, type Item } from './items.ts';
import { subtreeIds, getLocation } from './locations.ts';
import { groupRule, matchables, matchesGroup, parseStoredGroupRule } from './match.ts';
import { assertCategory, assertTags } from './taxonomy.ts';
import { convert, countableAmount, findUnit, sumByUnit, toSystem } from './units.ts';
import { addQty, roundQty } from './qty.ts';
import { boolish, optDecimal, optText, parse, reqText } from './validate.ts';

export type Group = Row<'groups'>;

const positiveOpt = optDecimal.refine(
	(v) => v === null || v === undefined || v > 0,
	'must be more than 0'
);

export const groupInput = z
	.object({
		name: reqText(200),
		description: optText(2000),
		display_unit: z
			.string()
			.trim()
			.refine((u) => !!findUnit(u), 'unknown unit')
			.transform((u) => findUnit(u)?.code ?? u),
		membership: z.enum(['manual', 'rule']),
		rule: z.unknown().optional(),
		target_amount: positiveOpt,
		daily_need: positiveOpt,
		pinned: boolish.default(false)
	})
	.transform((g, ctx) => {
		let rule = null;
		if (g.membership === 'rule') {
			const r = groupRule.safeParse(g.rule ?? {});
			if (!r.success) {
				ctx.addIssue({
					code: 'custom',
					path: ['rule'],
					message: r.error.issues[0]?.message ?? 'a rule group needs a rule'
				});
				return z.NEVER;
			}
			rule = r.data;
		}
		return { ...g, rule };
	});

type GroupMember = Pick<
	Item,
	'id' | 'name' | 'tracking' | 'quantity' | 'unit' | 'size_amount' | 'size_unit'
>;

export async function getGroup(svc: Svc, access: Access, id: string): Promise<Group> {
	assertRead(access);
	const g = await svc.db
		.selectFrom('groups')
		.selectAll()
		.where('id', '=', id)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.executeTakeFirst();
	if (!g) throw new AppError('not_found', 'group not found');
	return g;
}

export async function listGroups(svc: Svc, access: Access): Promise<Group[]> {
	assertRead(access);
	return svc.db
		.selectFrom('groups')
		.selectAll()
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.orderBy('pinned', 'desc')
		.orderBy('name')
		.execute();
}

async function validate(svc: Svc, access: Access, data: z.infer<typeof groupInput>) {
	const conditions = data.rule?.conditions ?? [];
	const tagIds = [...new Set(conditions.filter((c) => c.field === 'tag').map((c) => c.value))];
	if (tagIds.length) await assertTags(svc, access, tagIds);
	for (const c of new Set(conditions.filter((c) => c.field === 'category').map((c) => c.value)))
		await assertCategory(svc, access, c);
}

function columns(data: z.infer<typeof groupInput>) {
	return {
		name: data.name,
		description: data.description ?? null,
		display_unit: data.display_unit,
		membership: data.membership,
		rule: data.rule ? JSON.stringify(data.rule) : null,
		target_amount: data.target_amount ?? null,
		daily_need: data.daily_need ?? null,
		pinned: data.pinned ? 1 : 0
	};
}

export async function createGroup(svc: Svc, access: Access, raw: unknown): Promise<Group> {
	assertWrite(access);
	const data = parse(groupInput, raw);
	return tx(svc, async (s) => {
		await validate(s, access, data);
		const now = nowIso(s);
		const row: Group = {
			id: newId(),
			collection_id: access.collectionId,
			...columns(data),
			created_at: now,
			updated_at: now,
			deleted_at: null
		};
		await s.db.insertInto('groups').values(row).execute();
		await recordHistory(s, access, 'group', row.id, 'create', null, row);
		return row;
	});
}

export async function updateGroup(
	svc: Svc,
	access: Access,
	id: string,
	raw: unknown
): Promise<Group> {
	assertWrite(access);
	const data = parse(groupInput, raw);
	return tx(svc, async (s) => {
		const before = await getGroup(s, access, id);
		await validate(s, access, data);
		await s.db
			.updateTable('groups')
			.set({ ...columns(data), updated_at: nowIso(s) })
			.where('id', '=', id)
			.execute();
		const after = await getGroup(s, access, id);
		await recordHistory(s, access, 'group', id, 'update', before, after);
		return after;
	});
}

export async function deleteGroup(svc: Svc, access: Access, id: string): Promise<void> {
	assertWrite(access);
	await tx(svc, async (s) => {
		const before = await getGroup(s, access, id);
		const now = nowIso(s);
		await s.db
			.updateTable('groups')
			.set({ deleted_at: now, updated_at: now })
			.where('id', '=', id)
			.execute();
		await recordHistory(s, access, 'group', id, 'delete', before, { ...before, deleted_at: now });
	});
}

export async function addGroupMember(
	svc: Svc,
	access: Access,
	groupId: string,
	itemId: string
): Promise<void> {
	assertWrite(access);
	await tx(svc, async (s) => {
		const g = await getGroup(s, access, groupId);
		if (g.membership !== 'manual')
			throw new AppError('validation', 'members of a rule group come from its rule');
		const item = await getItem(s, access, itemId);
		const existing = await s.db
			.selectFrom('group_members')
			.select('item_id')
			.where('group_id', '=', groupId)
			.where('item_id', '=', itemId)
			.executeTakeFirst();
		if (existing)
			throw new AppError('validation', 'already in this group', [
				{ path: 'item_id', message: 'already a member' }
			]);
		await s.db
			.insertInto('group_members')
			.values({ collection_id: access.collectionId, group_id: groupId, item_id: itemId })
			.execute();
		await recordHistory(s, access, 'group', groupId, 'update', null, {
			member_added: { id: item.id, name: item.name }
		});
	});
}

export async function removeGroupMember(
	svc: Svc,
	access: Access,
	groupId: string,
	itemId: string
): Promise<void> {
	assertWrite(access);
	await tx(svc, async (s) => {
		await getGroup(s, access, groupId);
		const r = await s.db
			.deleteFrom('group_members')
			.where('group_id', '=', groupId)
			.where('item_id', '=', itemId)
			.executeTakeFirst();
		if (!Number(r.numDeletedRows)) throw new AppError('not_found', 'not a member');
		await recordHistory(s, access, 'group', groupId, 'update', { member_removed: itemId }, null);
	});
}

const MEMBER_COLS = [
	'id',
	'name',
	'tracking',
	'quantity',
	'unit',
	'size_amount',
	'size_unit'
] as const;

/** Live, non-retired members: manual rows, or the items matching the rule (kits excluded). */
async function membersOf(svc: Svc, access: Access, g: Group): Promise<GroupMember[]> {
	if (g.membership === 'manual') {
		return svc.db
			.selectFrom('group_members as gm')
			.innerJoin('items as i', 'i.id', 'gm.item_id')
			.select(MEMBER_COLS.map((c) => `i.${c}` as const))
			.where('gm.group_id', '=', g.id)
			.where('i.deleted_at', 'is', null)
			.where('i.status', '!=', 'retired')
			.execute();
	}
	const rule = parseStoredGroupRule(g.rule);
	if (!rule) return [];
	const items = await svc.db
		.selectFrom('items')
		.select([...MEMBER_COLS, 'category_id'])
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.where('status', '!=', 'retired')
		.where('is_kit', '=', 0)
		.execute();
	return (await matchables(svc, items)).filter((i) => matchesGroup(rule, i));
}

/** Manual members that no longer count (retired or in the trash); listed so they can be removed. */
async function inactiveMembers(svc: Svc, g: Group): Promise<{ id: string; name: string }[]> {
	if (g.membership !== 'manual') return [];
	return svc.db
		.selectFrom('group_members as gm')
		.innerJoin('items as i', 'i.id', 'gm.item_id')
		.select(['i.id', 'i.name'])
		.where('gm.group_id', '=', g.id)
		.where((eb) => eb.or([eb('i.deleted_at', 'is not', null), eb('i.status', '=', 'retired')]))
		.execute();
}

export interface GroupTotals {
	group: Group;
	/** in the viewer's unit system */
	total: { amount: number; unit: string };
	total_in_display_unit: number;
	target: { amount: number; unit: string } | null;
	/** total / target (can exceed 1); null without a target */
	progress: number | null;
	/** total / daily need; null without a daily need */
	days_of_supply: number | null;
	members: { item_id: string; name: string; amount: number; unit: string }[];
	excluded: {
		item_id: string;
		name: string;
		reason: 'no_amount' | 'other_dimension' | 'inactive';
	}[];
}

export async function groupTotals(svc: Svc, access: Access, id: string): Promise<GroupTotals> {
	const g = await getGroup(svc, access, id);
	return totalsFor(svc, access, g);
}

async function totalsFor(svc: Svc, access: Access, g: Group): Promise<GroupTotals> {
	const members = (await membersOf(svc, access, g)).sort((a, b) => a.name.localeCompare(b.name));
	const qty = await quantities(svc, members);
	const sys = access.unitSystem;
	let total = 0;
	const counted: GroupTotals['members'] = [];
	const excluded: GroupTotals['excluded'] = [];
	for (const m of members) {
		const a = countableAmount({ ...m, quantity: qty.get(m.id) ?? 0 });
		if (!a) {
			excluded.push({ item_id: m.id, name: m.name, reason: 'no_amount' });
			continue;
		}
		const inDisplay = convert(a.amount, a.unit, g.display_unit);
		if (inDisplay === undefined) {
			// a plain count ("4 ea") in a measured group is missing its size, not "another dimension"
			const reason = a.dimension === 'count' ? 'no_amount' : 'other_dimension';
			excluded.push({ item_id: m.id, name: m.name, reason });
			continue;
		}
		total = addQty(total, inDisplay);
		const shown = toSystem(inDisplay, g.display_unit, sys);
		counted.push({ item_id: m.id, name: m.name, amount: shown.amount, unit: shown.unit });
	}
	for (const x of await inactiveMembers(svc, g))
		excluded.push({ item_id: x.id, name: x.name, reason: 'inactive' });
	excluded.sort((a, b) => a.name.localeCompare(b.name));
	return {
		group: g,
		total: toSystem(total, g.display_unit, sys),
		total_in_display_unit: total,
		target: g.target_amount !== null ? toSystem(g.target_amount, g.display_unit, sys) : null,
		progress: g.target_amount ? roundQty(total / g.target_amount) : null,
		days_of_supply: g.daily_need ? roundQty(total / g.daily_need) : null,
		members: counted,
		excluded
	};
}

/** Totals of every group (for the groups page and the dashboard). */
export async function allGroupTotals(
	svc: Svc,
	access: Access,
	opts: { pinnedOnly?: boolean } = {}
): Promise<GroupTotals[]> {
	const groups = (await listGroups(svc, access)).filter((g) => !opts.pinnedOnly || g.pinned);
	const out = [];
	for (const g of groups) out.push(await totalsFor(svc, access, g));
	return out;
}

/** A location's subtree totals by unit (PLAN › Rules › Location rollups). Kit contents count; kits do not. */
export async function locationTotals(
	svc: Svc,
	access: Access,
	locationId: string
): Promise<{ amount: number; unit: string }[]> {
	await getLocation(svc, access, locationId);
	const locs = await subtreeIds(svc, access, locationId);
	const live = svc.db
		.selectFrom('items')
		.select([...MEMBER_COLS, 'is_kit'])
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.where('status', '!=', 'retired');
	const found: (GroupMember & { is_kit: number })[] = await live
		.where('location_id', 'in', locs)
		.execute();
	let frontier = found.filter((i) => i.is_kit).map((i) => i.id);
	while (frontier.length) {
		const inside = await live.where('parent_item_id', 'in', frontier).execute();
		const fresh = inside.filter((i) => !found.some((f) => f.id === i.id));
		found.push(...fresh);
		frontier = fresh.filter((i) => i.is_kit).map((i) => i.id);
	}
	const items = found.filter((i) => !i.is_kit);
	const qty = await quantities(svc, items);
	return sumByUnit(
		items.map((i) => ({ ...i, quantity: qty.get(i.id) ?? 0 })),
		access.unitSystem
	);
}
