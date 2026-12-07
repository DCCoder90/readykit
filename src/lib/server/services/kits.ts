/**
 * Kit status (PLAN › Rules › Kits): the worst of
 *   expired    — a content batch is past its effective expiry and still holds something
 *   incomplete — a template line is unmet, or a content item is below its minimum quantity
 *                (D-110), counting only non-expired stock
 *   due        — a point on the kit or any content is due today or overdue
 *   ok
 * Contents are all live, non-retired descendants (kits inside kits count).
 */
import { AppError } from '../errors.ts';
import { assertRead, assertWrite, tx, type Access, type Svc } from './context.ts';
import { effectiveExpiry } from './batches.ts';
import { descendantIds, getItem, patchItem, quantities } from './items.ts';
import { matchables, matches } from './match.ts';
import { addQty } from './qty.ts';
import { createTemplate, getTemplate, type Template, type TemplateLine } from './templates.ts';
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
	/** contents with a minimum quantity that have less (non-expired) than it */
	short: { item_id: string; name: string; have: number; min: number }[];
	/** contents checked against a minimum, and those without one (kits inside are not counted) */
	checked: number;
	unchecked: number;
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
				.select(['id', 'name', 'category_id', 'tracking', 'quantity', 'min_quantity', 'is_kit'])
				.where('id', 'in', ids)
				.where('deleted_at', 'is', null)
				.where('status', '!=', 'retired')
				.execute()
		: [];
	const contentIds = contents.map((c) => c.id);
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
	const candidates = await matchables(svc, contents);
	const lines: KitLineStatus[] = (template?.lines ?? []).map((l: TemplateLine) => {
		const matched = l.match
			? candidates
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

	const short: KitStatus['short'] = [];
	let checked = 0;
	let unchecked = 0;
	for (const c of contents) {
		if (c.is_kit) continue;
		if (c.min_quantity === null) {
			unchecked++;
			continue;
		}
		checked++;
		const have = usable.get(c.id) ?? 0;
		if (have < c.min_quantity)
			short.push({ item_id: c.id, name: c.name, have, min: c.min_quantity });
	}
	short.sort((a, b) => a.name.localeCompare(b.name));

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
		: lines.some((l) => !l.met) || short.length
			? 'incomplete'
			: due.length
				? 'due'
				: 'ok';
	return {
		status,
		expired,
		lines,
		short,
		checked,
		unchecked,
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

/** Live, non-retired, non-kit contents of a kit (nested kits' contents included). */
async function kitContents(svc: Svc, access: Access, kitId: string) {
	const kit = await getItem(svc, access, kitId);
	if (!kit.is_kit) throw new AppError('validation', 'not a kit');
	const ids = await descendantIds(svc, kitId);
	if (!ids.length) return [];
	return svc.db
		.selectFrom('items')
		.select(['id', 'name', 'tracking', 'quantity', 'min_quantity'])
		.where('id', 'in', ids)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.where('status', '!=', 'retired')
		.where('is_kit', '=', 0)
		.orderBy('name')
		.execute();
}

/**
 * "Set minimums to current counts" (D-110): each content item's minimum becomes what it holds now
 * (expired batches included: they still say what a full kit holds). Only items without a minimum,
 * unless `replace`; items holding nothing are skipped. Through patchItem, so history and the auto
 * shopping list follow.
 */
export async function setKitMinimums(
	svc: Svc,
	access: Access,
	kitId: string,
	opts: { replace?: boolean } = {}
): Promise<{ changed: number }> {
	assertWrite(access);
	return tx(svc, async (s) => {
		const contents = await kitContents(s, access, kitId);
		const qty = await quantities(s, contents);
		let changed = 0;
		for (const c of contents) {
			const have = qty.get(c.id) ?? 0;
			if (have <= 0) continue;
			if (c.min_quantity !== null && (!opts.replace || c.min_quantity === have)) continue;
			await patchItem(s, access, c.id, { min_quantity: have });
			changed++;
		}
		return { changed };
	});
}

/**
 * "Save contents as template" (D-110): one line per content item, matched by its name, requiring
 * its minimum (or its current count). The template is not attached to this kit.
 */
export async function templateFromKit(
	svc: Svc,
	access: Access,
	kitId: string,
	name: unknown
): Promise<Template> {
	assertWrite(access);
	return tx(svc, async (s) => {
		const contents = await kitContents(s, access, kitId);
		if (!contents.length) throw new AppError('validation', 'the kit is empty');
		const qty = await quantities(s, contents);
		const lines = contents.map((c) => {
			// a line matches by name, so it must not also count another item in the kit
			const others = contents.filter(
				(o) =>
					o.id !== c.id &&
					matches({ nameContains: c.name }, { name: o.name, category_id: null, tagIds: [] })
			);
			if (others.length)
				throw new AppError(
					'validation',
					`"${c.name}" would also count ${others.map((o) => `"${o.name}"`).join(', ')}: rename one first`
				);
			return {
				label: c.name,
				required_qty: Math.max(c.min_quantity ?? qty.get(c.id) ?? 0, 1),
				match: { nameContains: c.name }
			};
		});
		return createTemplate(s, access, { name, lines });
	});
}
