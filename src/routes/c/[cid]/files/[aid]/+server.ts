import { readAttachment } from '#lib/server/services/attachments.ts';
import { collectionAccess, guard } from '#lib/server/web.ts';
import type { RequestHandler } from './$types';

/** Serves an attachment (members only). `?v=thumb` for the thumbnail. */
export const GET: RequestHandler = async (event) => {
	const access = await collectionAccess(event);
	const variant = event.url.searchParams.get('v') === 'thumb' ? 'thumb' : 'original';
	const f = await guard(() =>
		readAttachment(event.locals.app.svc, access, event.params.aid, variant)
	);
	const etag = `"${f.sha256}-${variant}"`;
	if (event.request.headers.get('if-none-match') === etag)
		return new Response(null, { status: 304 });
	const inline =
		f.mime.startsWith('image/') || f.mime === 'application/pdf' || f.mime === 'text/plain';
	return new Response(f.data as unknown as BodyInit, {
		headers: {
			'content-type': f.mime === 'text/plain' ? 'text/plain; charset=utf-8' : f.mime,
			'content-length': String(f.data.byteLength),
			'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.filename}"`,
			'cache-control': 'private, max-age=86400',
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
			etag
		}
	});
};
