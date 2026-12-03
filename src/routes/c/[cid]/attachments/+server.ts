import { json } from '@sveltejs/kit';
import { uploadAttachment } from '#lib/server/services/attachments.ts';
import { AppError } from '#lib/server/errors.ts';
import type { OwnerType, AttachmentKind } from '#lib/server/db/schema.ts';
import { collectionAccess, field } from '#lib/server/web.ts';
import type { RequestHandler } from './$types';

/** Upload (multipart): file, owner_type, owner_id, kind?, caption?, available_offline? */
export const POST: RequestHandler = async (event) => {
	const access = await collectionAccess(event);
	const len = Number(event.request.headers.get('content-length') ?? 0);
	const max = event.locals.app.config.uploadMaxBytes;
	if (len > max + 64 * 1024) return json({ error: 'file_too_large' }, { status: 413 });
	const fd = await event.request.formData();
	const file = fd.get('file');
	if (!(file instanceof File)) return json({ error: 'validation' }, { status: 400 });
	try {
		const a = await uploadAttachment(event.locals.app.svc, access, {
			owner_type: field(fd, 'owner_type') as OwnerType,
			owner_id: field(fd, 'owner_id'),
			kind: (fd.get('kind') as AttachmentKind | null) ?? undefined,
			filename: file.name,
			caption: (fd.get('caption') as string | null) ?? null,
			available_offline: fd.get('available_offline') === '1',
			data: new Uint8Array(await file.arrayBuffer())
		});
		return json({ attachment: a }, { status: 201 });
	} catch (e) {
		if (e instanceof AppError)
			return json({ error: e.code, issues: e.issues }, { status: e.status });
		throw e;
	}
};
