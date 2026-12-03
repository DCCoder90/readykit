/**
 * Attachments: photos, manuals, receipts… stored through the Storage backend.
 * The browser converts HEIC to JPEG and downsizes photos before upload; the server validates
 * the real file type (magic bytes, not the declared type), enforces the size limit and makes
 * thumbnails for images.
 */
import { createHash } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import { z } from 'zod';
import type { AttachmentKind, OwnerType, Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { assertRead, assertWrite, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { boolish, optText, parse } from './validate.ts';

export type Attachment = Row<'attachments'>;

export const ALLOWED_MIME = [
	'image/jpeg',
	'image/png',
	'image/webp',
	'image/gif',
	'application/pdf',
	'text/plain'
] as const;
const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
export const THUMB_SIZE = 320;

const ownerType = z.enum(['item', 'location', 'inspection', 'batch', 'kit']);
const kind = z.enum(['photo', 'manual', 'receipt', 'other']);

/** Make a filename safe for storage keys and Content-Disposition. */
export function safeFilename(name: string): string {
	const base = name.split(/[\\/]/).pop() ?? 'file';
	const cleaned = base
		.normalize('NFKD')
		.replace(/\p{M}+/gu, '')
		.replace(/[^\w.-]+/g, '_')
		.replace(/_+/g, '_')
		.replace(/^[._]+/, '')
		.slice(-100);
	return cleaned || 'file';
}

/** Detect the real type of an upload. Returns null when it is not allowed. */
export async function sniffMime(data: Uint8Array, filename: string): Promise<string | null> {
	const ft = await fileTypeFromBuffer(data);
	if (ft) return (ALLOWED_MIME as readonly string[]).includes(ft.mime) ? ft.mime : null;
	// No magic number: accept plain UTF-8 text files only.
	if (/\.(txt|md|text)$/i.test(filename) && !data.includes(0)) {
		try {
			new TextDecoder('utf-8', { fatal: true }).decode(data);
			return 'text/plain';
		} catch {
			return null;
		}
	}
	return null;
}

async function assertOwner(svc: Svc, access: Access, type: OwnerType, id: string): Promise<void> {
	const table = {
		item: 'items',
		kit: 'items',
		location: 'locations',
		batch: 'batches',
		inspection: 'inspections'
	} as const;
	const row = await svc.db
		.selectFrom(table[type])
		.select('id')
		.where('id', '=', id)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.executeTakeFirst();
	if (!row) throw new AppError('not_found', `${type} not found`);
	if (type === 'kit') {
		const k = await svc.db
			.selectFrom('items')
			.select('is_kit')
			.where('id', '=', id)
			.executeTakeFirstOrThrow();
		if (!k.is_kit) throw new AppError('validation', 'not a kit');
	}
}

export interface UploadInput {
	owner_type: OwnerType;
	owner_id: string;
	kind?: AttachmentKind;
	filename: string;
	data: Uint8Array;
	caption?: string | null;
	is_primary?: boolean;
	available_offline?: boolean;
}

const uploadMeta = z.object({
	owner_type: ownerType,
	owner_id: z.string().min(1),
	kind: kind.default('other'),
	filename: z.string().min(1).max(255),
	caption: optText(500),
	is_primary: boolish.default(false),
	available_offline: boolish.default(false)
});

export async function uploadAttachment(
	svc: Svc,
	access: Access,
	input: UploadInput
): Promise<Attachment> {
	assertWrite(access);
	const meta = parse(uploadMeta, { ...input, data: undefined });
	if (input.data.byteLength > svc.limits.uploadMaxBytes) {
		throw new AppError('file_too_large', `max ${svc.limits.uploadMaxBytes} bytes`);
	}
	if (input.data.byteLength === 0) throw new AppError('validation', 'empty file');
	const mime = await sniffMime(input.data, meta.filename);
	if (!mime)
		throw new AppError('file_type_not_allowed', 'allowed: JPEG, PNG, WebP, GIF, PDF, plain text');
	await assertOwner(svc, access, meta.owner_type, meta.owner_id);

	const id = newId();
	const filename = safeFilename(meta.filename);
	const key = `${access.collectionId}/${id}/${filename}`;
	let thumbKey: string | null = null;
	await svc.storage.put(key, input.data, mime);
	try {
		if (IMAGE_MIME.has(mime)) {
			const thumb = await sharp(input.data, { animated: false })
				.rotate()
				.resize(THUMB_SIZE, THUMB_SIZE, { fit: 'cover' })
				.jpeg({ quality: 78 })
				.toBuffer();
			thumbKey = `${access.collectionId}/${id}/thumb.jpg`;
			await svc.storage.put(thumbKey, thumb, 'image/jpeg');
		}
		return await tx(svc, async (s) => {
			const now = nowIso(s);
			const row: Attachment = {
				id,
				collection_id: access.collectionId,
				owner_type: meta.owner_type,
				owner_id: meta.owner_id,
				kind: meta.kind === 'other' && IMAGE_MIME.has(mime) ? 'photo' : meta.kind,
				filename,
				mime,
				size: input.data.byteLength,
				sha256: createHash('sha256').update(input.data).digest('hex'),
				storage_key: key,
				thumb_key: thumbKey,
				caption: meta.caption ?? null,
				is_primary: 0,
				available_offline: meta.available_offline ? 1 : 0,
				created_at: now,
				updated_at: now,
				deleted_at: null
			};
			await s.db.insertInto('attachments').values(row).execute();
			const hasPrimary = await s.db
				.selectFrom('attachments')
				.select('id')
				.where('owner_type', '=', row.owner_type)
				.where('owner_id', '=', row.owner_id)
				.where('is_primary', '=', 1)
				.where('deleted_at', 'is', null)
				.executeTakeFirst();
			if (meta.is_primary || (!hasPrimary && row.kind === 'photo')) {
				await setPrimary(s, row);
				row.is_primary = 1;
			}
			await recordHistory(s, access, 'attachment', id, 'create', null, row);
			return row;
		});
	} catch (e) {
		await svc.storage.delete(key).catch(() => undefined);
		if (thumbKey) await svc.storage.delete(thumbKey).catch(() => undefined);
		throw e;
	}
}

async function setPrimary(svc: Svc, row: Pick<Attachment, 'id' | 'owner_type' | 'owner_id'>) {
	await svc.db
		.updateTable('attachments')
		.set({ is_primary: 0 })
		.where('owner_type', '=', row.owner_type)
		.where('owner_id', '=', row.owner_id)
		.execute();
	await svc.db.updateTable('attachments').set({ is_primary: 1 }).where('id', '=', row.id).execute();
}

export async function listAttachments(
	svc: Svc,
	access: Access,
	ownerType: OwnerType,
	ownerId: string
): Promise<Attachment[]> {
	assertRead(access);
	const types: OwnerType[] =
		ownerType === 'item' || ownerType === 'kit' ? ['item', 'kit'] : [ownerType];
	return svc.db
		.selectFrom('attachments')
		.selectAll()
		.where('collection_id', '=', access.collectionId)
		.where('owner_type', 'in', types)
		.where('owner_id', '=', ownerId)
		.where('deleted_at', 'is', null)
		.orderBy('is_primary', 'desc')
		.orderBy('created_at')
		.execute();
}

export async function getAttachment(svc: Svc, access: Access, id: string): Promise<Attachment> {
	assertRead(access);
	const row = await svc.db
		.selectFrom('attachments')
		.selectAll()
		.where('id', '=', id)
		.where('collection_id', '=', access.collectionId)
		.where('deleted_at', 'is', null)
		.executeTakeFirst();
	if (!row) throw new AppError('not_found', 'attachment not found');
	return row;
}

export async function readAttachment(
	svc: Svc,
	access: Access,
	id: string,
	variant: 'original' | 'thumb' = 'original'
): Promise<{ data: Uint8Array; mime: string; filename: string; sha256: string }> {
	const a = await getAttachment(svc, access, id);
	const key = variant === 'thumb' && a.thumb_key ? a.thumb_key : a.storage_key;
	const data = await svc.storage.get(key);
	if (!data) throw new AppError('not_found', 'file missing from storage');
	return {
		data,
		mime: variant === 'thumb' && a.thumb_key ? 'image/jpeg' : a.mime,
		filename: a.filename,
		sha256: a.sha256
	};
}

const patchInput = z.object({
	caption: optText(500),
	kind: kind.optional(),
	is_primary: boolish.optional(),
	available_offline: boolish.optional()
});

export async function updateAttachment(
	svc: Svc,
	access: Access,
	id: string,
	raw: unknown
): Promise<Attachment> {
	assertWrite(access);
	const p = parse(patchInput, raw);
	return tx(svc, async (s) => {
		const before = await getAttachment(s, access, id);
		const after: Attachment = {
			...before,
			caption: p.caption !== undefined ? p.caption : before.caption,
			kind: p.kind ?? before.kind,
			available_offline:
				p.available_offline === undefined ? before.available_offline : p.available_offline ? 1 : 0,
			updated_at: nowIso(s)
		};
		await s.db
			.updateTable('attachments')
			.set({
				caption: after.caption,
				kind: after.kind,
				available_offline: after.available_offline,
				updated_at: after.updated_at
			})
			.where('id', '=', id)
			.execute();
		if (p.is_primary) {
			await setPrimary(s, before);
			after.is_primary = 1;
		}
		await recordHistory(s, access, 'attachment', id, 'update', before, after);
		return after;
	});
}

export async function deleteAttachment(svc: Svc, access: Access, id: string): Promise<void> {
	assertWrite(access);
	await tx(svc, async (s) => {
		const before = await getAttachment(s, access, id);
		const now = nowIso(s);
		await s.db
			.updateTable('attachments')
			.set({ deleted_at: now, updated_at: now, is_primary: 0 })
			.where('id', '=', id)
			.execute();
		await recordHistory(s, access, 'attachment', id, 'delete', before, {
			...before,
			deleted_at: now
		});
	});
}

/** Primary photo per owner, for list thumbnails. */
export async function primaryPhotos(
	svc: Svc,
	access: Access,
	ownerIds: string[]
): Promise<Map<string, string>> {
	if (!ownerIds.length) return new Map();
	const rows = await svc.db
		.selectFrom('attachments')
		.select(['id', 'owner_id'])
		.where('collection_id', '=', access.collectionId)
		.where('owner_id', 'in', ownerIds)
		.where('is_primary', '=', 1)
		.where('deleted_at', 'is', null)
		.execute();
	return new Map(rows.map((r) => [r.owner_id, r.id]));
}
