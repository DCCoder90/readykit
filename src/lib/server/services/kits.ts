/**
 * Kit status (PLAN › Rules › Kits): the worst of
 *   expired    — a content batch is past its effective expiry and still holds something
 *   incomplete — a template line is unmet, counting only non-expired matching contents
 *   due        — a point on the kit or any content is due today or overdue
 *   ok
 * Contents are all live, non-retired descendants (kits inside kits count).
 */
import { AppError } from '../errors.ts';
import { assertRead, type Access, type Svc } from './context.ts';
import { effectiveExpiry } from './batches.ts';
import { descendantIds, getItem } from './items.ts';
import { matches } from './match.ts';
import { addQty } from './qty.ts';
import { getTemplate, type TemplateLine } from './templates.ts';
import { todayIn } from './time.ts';

export type KitState = 'expired' | 'incomplete' | 'due' | 'ok';

export interface KitLineStatus {
	line_id: string;
	label: string;
	required: number;
	have: number;
	met: boolean;
	matched: { id: string; name: string; qty: number }[];
}

export interface KitStatus {
	status: KitState;
	expired: {
		batch_id: string;
		item_id: string;
		item_name: string;
		quantity: number;
		effective_expiry: string;
	}[];
	lines: KitLineStatus[];
	due: {
		point_id: string;
		point_name: string;
		item_id: string;
		item_name: string;
		next_due: string;
	}[];
	template: { id: string; name: string } | null;
}

export async function kitStatus(svc: Svc, access: Access, kitId: string): Promise<KitStatus> {
	assertRead(access);
	const kit = await getItem(svc, access, kitId);
	if (!kit.is_kit) throw new AppError('validation', 'not a kit');
	const today = todayIn(access.timezone, svc.now());

	const ids = await descendantIds(svc, kitId);
	const contents = ids.length
		? await svc.db
				.selectFrom('items')
				.select(['id', 'name', 'category_id', 'tracking', 'quantity'])
				.where('id', 'in', ids)
				.where('deleted_at', 'is', null)
				.where('status', '!=', 'retired')
				.execute()
		: [];
	const contentIds = contents.map((c) => c.id);
	const tags = contentIds.length
		? await svc.db
				.selectFrom('item_tags')
				.select(['item_id', 'tag_id'])
				.where('item_id', 'in', contentIds)
				.execute()
		: [];
	const batches = contentIds.length
		? await svc.db
				.selectFrom('batches')
				.select(['id', 'item_id', 'quantity', 'printed_expiry', 'estimated_expiry'])
				.where('item_id', 'in', contentIds)
				.where('deleted_at', 'is', null)
				.where('quantity', '>', 0)
				.execute()
		: [];

	const names = new Map(contents.map((c) => [c.id, c.name]));
	const expired: KitStatus['expired'] = [];
	const usable = new Map<string, number>();
	for (const c of contents) if (c.tracking === 'simple') usable.set(c.id, c.quantity);
	for (const b of batches) {
		const eff = effectiveExpiry(b);
		if (eff !== null && eff < today) {
			expired.push({
				batch_id: b.id,
				item_id: b.item_id,
				item_name: names.get(b.item_id) ?? '',
				quantity: b.quantity,
				effective_expiry: eff
			});
		} else {
			usable.set(b.item_id, addQty(usable.get(b.item_id) ?? 0, b.quantity));
		}
	}
	expired.sort((a, b) => a.effective_expiry.localeCompare(b.effective_expiry));

	let template: Awaited<ReturnType<typeof getTemplate>> | null = null;
	if (kit.kit_template_id) {
		template = await getTemplate(svc, access, kit.kit_template_id).catch((e: unknown) => {
			if (e instanceof AppError && e.code === 'not_found') return null; // template in the trash
			throw e;
		});
	}
	const matchables = contents.map((c) => ({
		...c,
		tagIds: tags.filter((t) => t.item_id === c.id).map((t) => t.tag_id)
	}));
	const lines: KitLineStatus[] = (template?.lines ?? []).map((l: TemplateLine) => {
		const matched = l.match
			? matchables
					.filter((c) => matches(l.match as NonNullable<TemplateLine['match']>, c))
					.map((c) => ({ id: c.id, name: c.name, qty: usable.get(c.id) ?? 0 }))
			: [];
		const have = matched.reduce((sum, c) => addQty(sum, c.qty), 0);
		return {
			line_id: l.id,
			label: l.label,
			required: l.required_qty,
			have,
			met: have >= l.required_qty,
			matched
		};
	});

	const points = await svc.db
		.selectFrom('inspection_points as p')
		.innerJoin('items as i', 'i.id', 'p.item_id')
		.select([
			'p.id as point_id',
			'p.name as point_name',
			'i.id as item_id',
			'i.name as item_name',
			'p.next_due'
		])
		.where('p.item_id', 'in', [kitId, ...contentIds])
		.where('p.deleted_at', 'is', null)
		.where('p.next_due', 'is not', null)
		.where('p.next_due', '<=', today)
		.orderBy('p.next_due')
		.execute();
	const due = points.map((p) => ({ ...p, next_due: p.next_due as string }));

	const status: KitState = expired.length
		? 'expired'
		: lines.some((l) => !l.met)
			? 'incomplete'
			: due.length
				? 'due'
				: 'ok';
	return {
		status,
		expired,
		lines,
		due,
		template: template ? { id: template.id, name: template.name } : null
	};
}

/** Status of every live, non-retired kit in the collection. */
export async function allKitStatuses(
	svc: Svc,
	access: Access
): Promise<{ id: string; name: string; status: KitState }[]> {
	assertRead(access);
	const kits = await svc.db
		.selectFrom('items')
		.select(['id', 'name'])
		.where('collection_id', '=', access.collectionId)
		.where('is_kit', '=', 1)
		.where('deleted_at', 'is', null)
		.where('status', '!=', 'retired')
		.orderBy('name')
		.execute();
	const out = [];
	for (const k of kits)
		out.push({ id: k.id, name: k.name, status: (await kitStatus(svc, access, k.id)).status });
	return out;
}
