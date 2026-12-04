import { error } from '@sveltejs/kit';
import { PassThrough, Readable } from 'node:stream';
import { writeBackup } from '#lib/server/services/backup.ts';
import { requireUser } from '#lib/server/web.ts';
import type { RequestHandler } from './$types';

/** Download a complete backup. Streams as it is written; a failure aborts the download. */
export const GET: RequestHandler = (event) => {
	const user = requireUser(event);
	if (!user.is_instance_admin) error(403, { message: 'forbidden', code: 'forbidden' });
	const { svc } = event.locals.app;
	const out = new PassThrough();
	writeBackup(svc, out).catch((e: unknown) => {
		console.error('backup failed', e);
		out.destroy(e instanceof Error ? e : new Error(String(e)));
	});
	const stamp = svc.now().toISOString().slice(0, 16).replace(/[:T]/g, '-');
	return new Response(Readable.toWeb(out) as ReadableStream<Uint8Array>, {
		headers: {
			'content-type': 'application/gzip',
			'content-disposition': `attachment; filename="readykit-${stamp}.readykit.tar.gz"`,
			'cache-control': 'no-store'
		}
	});
};
