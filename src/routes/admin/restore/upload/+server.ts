import { json } from '@sveltejs/kit';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { stageBackup } from '#lib/server/services/backup.ts';
import { AppError } from '#lib/server/errors.ts';
import {
	cleanupStaging,
	newStageToken,
	stageDirFor,
	stagingRoot
} from '#lib/server/restore-staging.ts';
import { requireUser } from '#lib/server/web.ts';
import type { RequestHandler } from './$types';

/**
 * Upload a backup file (the raw file as the request body). It is unpacked and checked, not applied:
 * the response carries a token for the confirmation page.
 */
export const POST: RequestHandler = async (event) => {
	const user = requireUser(event);
	if (!user.is_instance_admin) return json({ error: 'forbidden' }, { status: 403 });
	const { svc, config } = event.locals.app;
	if (!event.request.body) return json({ error: 'invalid_backup' }, { status: 400 });
	cleanupStaging(config.dataDir);
	fs.mkdirSync(stagingRoot(config.dataDir), { recursive: true });
	const token = newStageToken();
	try {
		const body = Readable.fromWeb(event.request.body as import('node:stream/web').ReadableStream);
		// unpacked size: generous for JSON, which compresses well; files barely compress
		const summary = await stageBackup(
			svc,
			body,
			stageDirFor(config.dataDir, token) as string,
			config.restoreMaxBytes * 4
		);
		return json({ token, summary });
	} catch (e) {
		if (e instanceof AppError) return json({ error: e.code }, { status: e.status });
		throw e;
	}
};
