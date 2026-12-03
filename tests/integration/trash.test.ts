import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createItem, deleteItem, getItem, listItems } from '#lib/server/services/items.ts';
import { addBatch, deleteBatch, listBatches } from '#lib/server/services/batches.ts';
import { createLocation, deleteLocation, locationTree } from '#lib/server/services/locations.ts';
import { createTaxonomy, deleteTaxonomy, listTaxonomy } from '#lib/server/services/taxonomy.ts';
import { deleteAttachment, uploadAttachment } from '#lib/server/services/attachments.ts';
import { listTrash, purgeFromTrash, restoreFromTrash } from '#lib/server/services/trash.ts';
import { listHistory } from '#lib/server/services/history.ts';
import { createTestCtx, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';
import { makeJpeg } from '../helpers/images.ts';

describe.each(['local', 's3'] as const)('trash and history (%s storage)', (storageKind) => {
	let ctx: TestCtx;
	beforeAll(async () => {
		ctx = await createTestCtx({ storage: storageKind });
	});
	afterAll(async () => ctx.destroy());

	it('hides soft-deleted items everywhere and restores them', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const item = await createItem(ctx.svc, access, { name: 'Water filter' });
		await deleteItem(ctx.svc, access, item.id);
		await expect(getItem(ctx.svc, access, item.id)).rejects.toMatchObject({ code: 'not_found' });
		expect(await listItems(ctx.svc, access)).toEqual([]);
		expect(await listItems(ctx.svc, access, { q: 'filter' })).toEqual([]);
		const trash = await listTrash(ctx.svc, access);
		expect(trash.map((t) => [t.type, t.name])).toEqual([['item', 'Water filter']]);
		await restoreFromTrash(ctx.svc, access, 'item', item.id);
		expect((await getItem(ctx.svc, access, item.id)).name).toBe('Water filter');
		expect(await listTrash(ctx.svc, access)).toEqual([]);
		const h = await listHistory(ctx.svc, access, { entityId: item.id });
		expect(h.map((e) => e.action)).toEqual(['restore', 'delete', 'create']);
		expect(h[1].after?.deleted_at).toBeTruthy();
	});

	it("trashes and restores a kit's contents together with it", async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const kit = await createItem(ctx.svc, access, { name: 'Go bag', is_kit: true });
		const poncho = await createItem(ctx.svc, access, { name: 'Poncho', parent_item_id: kit.id });
		const torch = await createItem(ctx.svc, access, { name: 'Flashlight', parent_item_id: kit.id });
		// trashed on its own earlier: must NOT come back with the kit
		const old = await createItem(ctx.svc, access, { name: 'Old map', parent_item_id: kit.id });
		await deleteItem(ctx.svc, access, old.id);
		ctx.clock.now = new Date(ctx.clock.now.getTime() + 1000);
		await deleteItem(ctx.svc, access, kit.id);
		for (const id of [kit.id, poncho.id, torch.id])
			await expect(getItem(ctx.svc, access, id)).rejects.toMatchObject({ code: 'not_found' });
		const trash = await listTrash(ctx.svc, access);
		expect(trash.find((t) => t.id === kit.id)?.contents).toBe(2);
		expect(trash.find((t) => t.id === poncho.id)).toBeUndefined();
		await expect(restoreFromTrash(ctx.svc, access, 'item', poncho.id)).rejects.toMatchObject({
			code: 'conflict'
		});
		await restoreFromTrash(ctx.svc, access, 'item', kit.id);
		expect(
			(await listItems(ctx.svc, access, { parentItemId: kit.id })).map((i) => i.name).sort()
		).toEqual(['Flashlight', 'Poncho']);
		await expect(getItem(ctx.svc, access, old.id)).rejects.toMatchObject({ code: 'not_found' });
	});

	it('purge removes the rows and the files from storage', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const kit = await createItem(ctx.svc, access, { name: 'Car kit', is_kit: true });
		const content = await createItem(ctx.svc, access, {
			name: 'Jumper cables',
			parent_item_id: kit.id,
			tracking: 'batched'
		});
		const batch = await addBatch(ctx.svc, access, content.id, { quantity: 1 });
		const photo = await uploadAttachment(ctx.svc, access, {
			owner_type: 'item',
			owner_id: content.id,
			filename: 'cables.jpg',
			data: await makeJpeg(50, 50)
		});
		const receipt = await uploadAttachment(ctx.svc, access, {
			owner_type: 'batch',
			owner_id: batch.id,
			filename: 'receipt.jpg',
			data: await makeJpeg(40, 40)
		});
		const keys = [
			photo.storage_key,
			photo.thumb_key,
			receipt.storage_key,
			receipt.thumb_key
		] as string[];
		for (const k of keys) expect(await ctx.svc.storage.exists(k)).toBe(true);
		await deleteItem(ctx.svc, access, kit.id);
		await purgeFromTrash(ctx.svc, access, 'item', kit.id);
		for (const k of keys) expect(await ctx.svc.storage.exists(k)).toBe(false);
		for (const t of ['items', 'batches', 'attachments'] as const) {
			expect(
				await ctx.svc.db
					.selectFrom(t)
					.select('id')
					.where('collection_id', '=', access.collectionId)
					.execute()
			).toEqual([]);
		}
		expect(
			await ctx.svc.db
				.selectFrom('search_documents')
				.select('item_id')
				.where('collection_id', '=', access.collectionId)
				.execute()
		).toEqual([]);
		// history survives a purge and records it
		expect((await listHistory(ctx.svc, access, { entityId: kit.id }))[0].action).toBe('purge');
		await expect(purgeFromTrash(ctx.svc, access, 'item', kit.id)).rejects.toMatchObject({
			code: 'not_found'
		});
	});

	it('purges single attachments and batches, and only purges trashed things', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const item = await createItem(ctx.svc, access, { name: 'Rice', tracking: 'batched' });
		const b = await addBatch(ctx.svc, access, item.id, { quantity: 5 });
		const att = await uploadAttachment(ctx.svc, access, {
			owner_type: 'item',
			owner_id: item.id,
			filename: 'rice.jpg',
			data: await makeJpeg(20, 20)
		});
		await expect(purgeFromTrash(ctx.svc, access, 'attachment', att.id)).rejects.toMatchObject({
			code: 'not_found'
		});
		await deleteAttachment(ctx.svc, access, att.id);
		await purgeFromTrash(ctx.svc, access, 'attachment', att.id);
		expect(await ctx.svc.storage.exists(att.storage_key)).toBe(false);
		await deleteBatch(ctx.svc, access, b.id);
		await restoreFromTrash(ctx.svc, access, 'batch', b.id);
		expect(await listBatches(ctx.svc, access, item.id)).toHaveLength(1);
		await deleteBatch(ctx.svc, access, b.id);
		await purgeFromTrash(ctx.svc, access, 'batch', b.id);
		expect(
			await ctx.svc.db.selectFrom('batches').select('id').where('id', '=', b.id).executeTakeFirst()
		).toBeUndefined();
	});

	it('restores/purges locations, categories and tags with dependency checks', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const parent = await createLocation(ctx.svc, access, { name: 'Barn' });
		const child = await createLocation(ctx.svc, access, { name: 'Loft', parent_id: parent.id });
		const item = await createItem(ctx.svc, access, { name: 'Hay', location_id: child.id });
		await deleteItem(ctx.svc, access, item.id);
		await deleteLocation(ctx.svc, access, child.id);
		await deleteLocation(ctx.svc, access, parent.id);
		await expect(restoreFromTrash(ctx.svc, access, 'location', child.id)).rejects.toMatchObject({
			code: 'conflict'
		});
		await expect(restoreFromTrash(ctx.svc, access, 'item', item.id)).rejects.toMatchObject({
			code: 'conflict'
		});
		await expect(purgeFromTrash(ctx.svc, access, 'location', child.id)).rejects.toMatchObject({
			code: 'has_trashed_dependents'
		});
		await restoreFromTrash(ctx.svc, access, 'location', parent.id);
		await restoreFromTrash(ctx.svc, access, 'location', child.id);
		await restoreFromTrash(ctx.svc, access, 'item', item.id);
		expect((await locationTree(ctx.svc, access)).map((l) => l.name)).toEqual(['Barn', 'Loft']);

		const cat = await createTaxonomy(ctx.svc, access, 'category', { name: 'Feed' });
		const tagged = await createItem(ctx.svc, access, { name: 'Oats', category_id: cat.id });
		await deleteTaxonomy(ctx.svc, access, 'category', cat.id);
		expect(await listTaxonomy(ctx.svc, access, 'category')).toEqual([]);
		await purgeFromTrash(ctx.svc, access, 'category', cat.id);
		expect((await getItem(ctx.svc, access, tagged.id)).category_id).toBeNull();
	});
});
