import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import {
	deleteAttachment,
	listAttachments,
	readAttachment,
	sniffMime,
	updateAttachment,
	uploadAttachment,
	safeFilename
} from '#lib/server/services/attachments.ts';
import { createItem } from '#lib/server/services/items.ts';
import { createLocation } from '#lib/server/services/locations.ts';
import { createTestCtx, memberAccess, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';
import { makeJpeg, makePng, PDF } from '../helpers/images.ts';

describe('attachments', () => {
	let ctx: TestCtx;
	beforeAll(async () => {
		ctx = await createTestCtx({ uploadMaxBytes: 300_000 });
	});
	afterAll(async () => ctx.destroy());

	it('stores a photo, hashes it and makes a JPEG thumbnail', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const item = await createItem(ctx.svc, access, { name: 'Generator' });
		const jpeg = await makeJpeg(800, 600);
		const a = await uploadAttachment(ctx.svc, access, {
			owner_type: 'item',
			owner_id: item.id,
			filename: 'IMG 0001.jpg',
			data: jpeg
		});
		expect(a).toMatchObject({
			mime: 'image/jpeg',
			kind: 'photo',
			is_primary: 1,
			filename: 'IMG_0001.jpg',
			size: jpeg.byteLength
		});
		expect(a.sha256).toBe(createHash('sha256').update(jpeg).digest('hex'));
		const original = await readAttachment(ctx.svc, access, a.id);
		expect(Buffer.from(original.data).equals(Buffer.from(jpeg))).toBe(true);
		const thumb = await readAttachment(ctx.svc, access, a.id, 'thumb');
		expect(thumb.mime).toBe('image/jpeg');
		const meta = await sharp(Buffer.from(thumb.data)).metadata();
		expect([meta.width, meta.height]).toEqual([320, 320]);
	});

	it('detects the real type and rejects disallowed files', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const loc = await createLocation(ctx.svc, access, { name: 'Shed' });
		const base = { owner_type: 'location' as const, owner_id: loc.id };
		// a PNG named .jpg is stored as PNG
		const png = await uploadAttachment(ctx.svc, access, {
			...base,
			filename: 'fake.jpg',
			data: await makePng()
		});
		expect(png.mime).toBe('image/png');
		const pdf = await uploadAttachment(ctx.svc, access, {
			...base,
			filename: 'manual.pdf',
			kind: 'manual',
			data: PDF,
			available_offline: true
		});
		expect(pdf).toMatchObject({
			mime: 'application/pdf',
			kind: 'manual',
			thumb_key: null,
			available_offline: 1
		});
		const txt = await uploadAttachment(ctx.svc, access, {
			...base,
			filename: 'notes.txt',
			data: new TextEncoder().encode('Change oil every 100h')
		});
		expect(txt.mime).toBe('text/plain');
		const exe = new Uint8Array([
			0x4d, 0x5a, 0x90, 0x00, 0x03, 0, 0, 0, 0x04, 0, 0, 0, 0xff, 0xff, 0, 0
		]);
		await expect(
			uploadAttachment(ctx.svc, access, { ...base, filename: 'tool.exe', data: exe })
		).rejects.toMatchObject({ code: 'file_type_not_allowed' });
		await expect(
			uploadAttachment(ctx.svc, access, { ...base, filename: 'payload.txt', data: exe })
		).rejects.toMatchObject({ code: 'file_type_not_allowed' });
		// HEIC must be converted in the browser first
		const heicHeader = new Uint8Array([
			0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0, 0x6d, 0x69, 0x66,
			0x31, 0x68, 0x65, 0x69, 0x63
		]);
		await expect(
			uploadAttachment(ctx.svc, access, { ...base, filename: 'IMG.HEIC', data: heicHeader })
		).rejects.toMatchObject({ code: 'file_type_not_allowed' });
		expect(await sniffMime(new Uint8Array([0xff, 0xfe, 0x00]), 'x.txt')).toBeNull();
	});

	it('enforces the configured size limit', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const item = await createItem(ctx.svc, access, { name: 'Big' });
		const big = await makeJpeg(1600, 1600);
		expect(big.byteLength).toBeGreaterThan(300_000);
		await expect(
			uploadAttachment(ctx.svc, access, {
				owner_type: 'item',
				owner_id: item.id,
				filename: 'big.jpg',
				data: big
			})
		).rejects.toMatchObject({ code: 'file_too_large', status: 413 });
		await expect(
			uploadAttachment(ctx.svc, access, {
				owner_type: 'item',
				owner_id: item.id,
				filename: 'e.txt',
				data: new Uint8Array()
			})
		).rejects.toMatchObject({ code: 'validation' });
	});

	it('manages primary photo, captions and offline flag; viewers cannot upload', async () => {
		const { access } = await ownerWithCollection(ctx.svc);
		const item = await createItem(ctx.svc, access, { name: 'Tent' });
		const a = await uploadAttachment(ctx.svc, access, {
			owner_type: 'item',
			owner_id: item.id,
			filename: 'a.jpg',
			data: await makeJpeg(100, 100)
		});
		const b = await uploadAttachment(ctx.svc, access, {
			owner_type: 'item',
			owner_id: item.id,
			filename: 'b.jpg',
			data: await makeJpeg(120, 100)
		});
		expect(b.is_primary).toBe(0);
		await updateAttachment(ctx.svc, access, b.id, {
			is_primary: true,
			caption: 'Packed',
			available_offline: '1'
		});
		const list = await listAttachments(ctx.svc, access, 'item', item.id);
		expect(list.map((x) => [x.id, x.is_primary, x.available_offline])).toEqual([
			[b.id, 1, 1],
			[a.id, 0, 0]
		]);
		await deleteAttachment(ctx.svc, access, a.id);
		expect(await listAttachments(ctx.svc, access, 'item', item.id)).toHaveLength(1);
		const viewer = await memberAccess(ctx.svc, access.collectionId, 'viewer');
		await expect(
			uploadAttachment(ctx.svc, viewer, {
				owner_type: 'item',
				owner_id: item.id,
				filename: 'v.jpg',
				data: await makeJpeg(10, 10)
			})
		).rejects.toMatchObject({ code: 'forbidden' });
		expect((await readAttachment(ctx.svc, viewer, b.id)).filename).toBe('b.jpg');
	});

	it('does not attach to or serve files of another collection', async () => {
		const a = await ownerWithCollection(ctx.svc);
		const b = await ownerWithCollection(ctx.svc);
		const item = await createItem(ctx.svc, a.access, { name: 'Private' });
		const att = await uploadAttachment(ctx.svc, a.access, {
			owner_type: 'item',
			owner_id: item.id,
			filename: 'p.jpg',
			data: await makeJpeg(10, 10)
		});
		await expect(readAttachment(ctx.svc, b.access, att.id)).rejects.toMatchObject({
			code: 'not_found'
		});
		await expect(
			uploadAttachment(ctx.svc, b.access, {
				owner_type: 'item',
				owner_id: item.id,
				filename: 'x.jpg',
				data: await makeJpeg(10, 10)
			})
		).rejects.toMatchObject({ code: 'not_found' });
	});

	it('sanitises filenames', () => {
		expect(safeFilename('../../etc/passwd')).toBe('passwd');
		expect(safeFilename('C:\\Users\\me\\Désktop photo (1).JPG')).toBe('Desktop_photo_1_.JPG');
		expect(safeFilename('...')).toBe('file');
	});
});
