/** Form actions shared by several pages. */
import type { RequestEvent } from '@sveltejs/kit';
import { deleteAttachment, updateAttachment } from './services/attachments.ts';
import { act, collectionAccess, formObject } from './web.ts';

type Ev = Parameters<typeof collectionAccess>[0] & Pick<RequestEvent, 'request'>;

export const attachmentActions = {
	attachmentUpdate: async (event: Ev) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(() =>
			updateAttachment(event.locals.app.svc, access, String(v.attachment_id), v)
		);
		return r.ok ? { ok: true } : r.failure;
	},
	attachmentDelete: async (event: Ev) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(() =>
			deleteAttachment(event.locals.app.svc, access, String(v.attachment_id))
		);
		return r.ok ? { ok: true } : r.failure;
	}
};
