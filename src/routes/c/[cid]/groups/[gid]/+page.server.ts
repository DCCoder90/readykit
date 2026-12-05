import { redirect } from '@sveltejs/kit';
import {
	addGroupMember,
	deleteGroup,
	getGroup,
	groupTotals,
	removeGroupMember,
	updateGroup
} from '#lib/server/services/groups.ts';
import { listItems } from '#lib/server/services/items.ts';
import { listTaxonomy } from '#lib/server/services/taxonomy.ts';
import { UNIT_CODES } from '#lib/server/services/units.ts';
import { parseStoredGroupRule } from '#lib/server/services/match.ts';
import { act, collectionAccess, field, guard } from '#lib/server/web.ts';
import { groupFromForm } from '#lib/server/group-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const group = await guard(() => getGroup(svc, access, event.params.gid));
	const totals = await groupTotals(svc, access, group.id);
	// every member row, including retired/trashed items, so they are not offered again
	const memberIds = new Set(
		(
			await svc.db
				.selectFrom('group_members')
				.select('item_id')
				.where('group_id', '=', group.id)
				.execute()
		).map((r) => r.item_id)
	);
	const candidates =
		group.membership === 'manual'
			? (await listItems(svc, access, {}))
					.filter((i) => !i.is_kit && !memberIds.has(i.id))
					.map((i) => ({ id: i.id, name: i.name }))
			: [];
	const rule = group.membership === 'rule' ? parseStoredGroupRule(group.rule) : null;
	const tags = await listTaxonomy(svc, access, 'tag');
	const categories = await listTaxonomy(svc, access, 'category');
	const names = new Map([...tags, ...categories].map((t) => [t.id, t.name]));
	return {
		group,
		totals,
		candidates,
		values: { ...group, rule: rule ?? {} },
		// readable rule for the page; names are null for tags/categories in the trash
		ruleSummary: rule && {
			mode: rule.mode,
			conditions: rule.conditions.map((c) => ({
				field: c.field,
				negate: c.negate,
				value: c.field === 'name' ? c.value : (names.get(c.value) ?? null)
			}))
		},
		units: UNIT_CODES,
		tags,
		categories
	};
};

export const actions: Actions = {
	update: async (event) => {
		const access = await collectionAccess(event);
		const values = groupFromForm(await event.request.formData());
		const r = await act(
			() => updateGroup(event.locals.app.svc, access, event.params.gid, values),
			values
		);
		return r.ok ? { ok: true, saved: true } : r.failure;
	},
	addMember: async (event) => {
		const access = await collectionAccess(event);
		const fd = await event.request.formData();
		const r = await act(() =>
			addGroupMember(event.locals.app.svc, access, event.params.gid, field(fd, 'item_id'))
		);
		return r.ok ? { ok: true } : r.failure;
	},
	removeMember: async (event) => {
		const access = await collectionAccess(event);
		const fd = await event.request.formData();
		const r = await act(() =>
			removeGroupMember(event.locals.app.svc, access, event.params.gid, field(fd, 'item_id'))
		);
		return r.ok ? { ok: true } : r.failure;
	},
	delete: async (event) => {
		const access = await collectionAccess(event);
		const r = await act(() => deleteGroup(event.locals.app.svc, access, event.params.gid));
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/groups`);
	}
};
