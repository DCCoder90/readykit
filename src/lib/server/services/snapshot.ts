/** Builds the read-only offline snapshot for one user (PLAN › Offline). */
import { SNAPSHOT_VERSION, type Snapshot, type SnapshotCollection } from '../../snapshot.ts';
import { loadAccess, type Access, type Svc } from './context.ts';
import { listCollectionsForUser } from './collections.ts';
import { effectiveExpiry } from './batches.ts';
import { quantities } from './items.ts';
import { kitStatus } from './kits.ts';
import { allGroupTotals } from './groups.ts';
import { listShopping } from './shopping.ts';
import { itemAmount, toSystem } from './units.ts';

export async function buildSnapshot(
	svc: Svc,
	user: { id: string; name: string; unit_system: 'metric' | 'imperial' }
): Promise<Snapshot> {
	const collections: SnapshotCollection[] = [];
	for (const c of await listCollectionsForUser(svc, user.id)) {
		const access = await loadAccess(svc, user.id, c.id);
		collections.push(await collectionSnapshot(svc, { ...access, unitSystem: user.unit_system }));
	}
	return {
		version: SNAPSHOT_VERSION,
		generated_at: svc.now().toISOString(),
		user: { id: user.id, name: user.name, unit_system: user.unit_system },
		collections
	};
}

async function collectionSnapshot(svc: Svc, access: Access): Promise<SnapshotCollection> {
	const cid = access.collectionId;
	const col = await svc.db
		.selectFrom('collections')
		.selectAll()
		.where('id', '=', cid)
		.executeTakeFirstOrThrow();
	const locations = await svc.db
		.selectFrom('locations')
		.select(['id', 'name', 'parent_id', 'description', 'label_slug'])
		.where('collection_id', '=', cid)
		.where('deleted_at', 'is', null)
		.orderBy('name')
		.execute();
	const items = await svc.db
		.selectFrom('items as i')
		.leftJoin('categories as c', (j) =>
			j.onRef('c.id', '=', 'i.category_id').on('c.deleted_at', 'is', null)
		)
		.selectAll('i')
		.select('c.name as category')
		.where('i.collection_id', '=', cid)
		.where('i.deleted_at', 'is', null)
		.orderBy('i.name')
		.execute();
	const ids = items.map((i) => i.id);
	const tags = ids.length
		? await svc.db
				.selectFrom('item_tags as it')
				.innerJoin('tags as t', 't.id', 'it.tag_id')
				.select(['it.item_id', 't.name'])
				.where('it.item_id', 'in', ids)
				.where('t.deleted_at', 'is', null)
				.orderBy('t.name')
				.execute()
		: [];
	const qty = await quantities(svc, items);
	const batches = ids.length
		? await svc.db
				.selectFrom('batches')
				.selectAll()
				.where('item_id', 'in', ids)
				.where('deleted_at', 'is', null)
				.where('quantity', '>', 0)
				.execute()
		: [];
	const points = ids.length
		? await svc.db
				.selectFrom('inspection_points')
				.select([
					'id',
					'item_id',
					'name',
					'checklist',
					'interval_value',
					'interval_unit',
					'next_due',
					'last_done_on'
				])
				.where('item_id', 'in', ids)
				.where('deleted_at', 'is', null)
				.orderBy('name')
				.execute()
		: [];
	const kits: SnapshotCollection['kits'] = [];
	for (const k of items.filter((i) => i.is_kit)) {
		const s = await kitStatus(svc, access, k.id);
		kits.push({
			item_id: k.id,
			status: s.status,
			template: s.template?.name ?? null,
			short: s.short.map((x) => ({ name: x.name, have: x.have, min: x.min })),
			lines: s.lines.map((l) => ({
				label: l.label,
				have: l.have,
				required: l.required,
				met: l.met
			}))
		});
	}
	const groups = (await allGroupTotals(svc, access)).map((t) => ({
		id: t.group.id,
		name: t.group.name,
		pinned: !!t.group.pinned,
		total: t.total,
		target: t.target,
		progress: t.progress,
		days_of_supply: t.days_of_supply,
		members: t.members
	}));
	const shopping = (await listShopping(svc, access, { status: 'open' })).map((r) => ({
		id: r.id,
		text: r.text,
		quantity: r.quantity,
		unit: r.item_unit,
		reason: r.reason
	}));
	const attachments = await svc.db
		.selectFrom('attachments')
		.select(['id', 'owner_type', 'owner_id', 'kind', 'filename', 'mime', 'size', 'caption'])
		.where('collection_id', '=', cid)
		.where('deleted_at', 'is', null)
		.where('available_offline', '=', 1)
		.orderBy('filename')
		.execute();
	// only files whose owner is live (an item/kit, location, batch, or an inspection of a live item)
	const inspections = ids.length
		? await svc.db
				.selectFrom('inspections')
				.select('id')
				.where('item_id', 'in', ids)
				.where('deleted_at', 'is', null)
				.execute()
		: [];
	const liveOwners = new Set([
		...ids,
		...locations.map((l) => l.id),
		...batches.map((b) => b.id),
		...inspections.map((i) => i.id)
	]);

	return {
		id: cid,
		name: col.name,
		timezone: col.timezone,
		role: access.role,
		soon_days: col.digest_days,
		locations,
		items: items.map((i) => {
			const q = qty.get(i.id) ?? 0;
			const amount = itemAmount({ ...i, quantity: q });
			return {
				id: i.id,
				name: i.name,
				purpose: i.purpose,
				notes: i.notes,
				category: i.category,
				tags: tags.filter((t) => t.item_id === i.id).map((t) => t.name),
				location_id: i.location_id,
				parent_item_id: i.parent_item_id,
				unit: i.unit,
				tracking: i.tracking,
				qty: q,
				min_quantity: i.min_quantity,
				status: i.status,
				is_kit: !!i.is_kit,
				restock_flag: !!i.restock_flag,
				needs_first_test: !!i.needs_first_test,
				total: amount ? toSystem(amount.amount, amount.unit, access.unitSystem) : null
			};
		}),
		batches: batches.map((b) => ({
			id: b.id,
			item_id: b.item_id,
			quantity: b.quantity,
			effective_expiry: effectiveExpiry(b),
			vendor: b.vendor
		})),
		points,
		kits,
		groups,
		shopping,
		attachments: attachments
			.filter((a) => liveOwners.has(a.owner_id))
			.map((a) => ({ ...a, url: `/c/${cid}/files/${a.id}` }))
	};
}
