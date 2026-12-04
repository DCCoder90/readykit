import { error, redirect } from '@sveltejs/kit';
import fs from 'node:fs';
import {
	applyBackup,
	instanceIsEmpty,
	REPLACE_PHRASE,
	stagedSummary
} from '#lib/server/services/backup.ts';
import { stageDirFor } from '#lib/server/restore-staging.ts';
import { act, field, requireUser } from '#lib/server/web.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

function admin(event: RequestEvent | Parameters<PageServerLoad>[0]) {
	const user = requireUser(event);
	if (!user.is_instance_admin) error(403, { message: 'forbidden', code: 'forbidden' });
	return event.locals.app;
}

export const load: PageServerLoad = async (event) => {
	const { svc, config } = admin(event);
	const token = event.url.searchParams.get('token');
	const dir = stageDirFor(config.dataDir, token);
	let summary = null;
	if (dir && fs.existsSync(dir)) {
		const r = await act(() => stagedSummary(svc, dir));
		if (r.ok) summary = r.value;
	}
	return {
		token: summary ? token : null,
		summary,
		expired: !!token && !summary,
		empty: await instanceIsEmpty(svc),
		phrase: REPLACE_PHRASE
	};
};

export const actions: Actions = {
	apply: async (event) => {
		const { svc, config } = admin(event);
		const fd = await event.request.formData();
		const dir = stageDirFor(config.dataDir, field(fd, 'token'));
		if (!dir || !fs.existsSync(dir)) return { error: 'not_found' as const, issues: [] };
		const r = await act(() => applyBackup(svc, dir, field(fd, 'confirm') || null));
		if (!r.ok) return r.failure;
		// every session was replaced with the backup's (i.e. none): sign in again
		redirect(303, '/login?restored=1');
	},
	cancel: async (event) => {
		const { config } = admin(event);
		const fd = await event.request.formData();
		const dir = stageDirFor(config.dataDir, field(fd, 'token'));
		if (dir) fs.rmSync(dir, { recursive: true, force: true });
		redirect(303, '/admin');
	}
};
