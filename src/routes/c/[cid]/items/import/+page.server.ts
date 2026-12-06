import { fail } from '@sveltejs/kit';
import { assertWrite } from '#lib/server/services/context.ts';
import {
	applyImport,
	importInputFromCsv,
	planImport,
	type ImportPlan
} from '#lib/server/services/import.ts';
import { act, collectionAccess, field, guard } from '#lib/server/web.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	await guard(() => Promise.resolve().then(() => assertWrite(access)));
	return {};
};

/** The CSV from the upload (a file wins over pasted text). */
async function csvText(fd: FormData): Promise<string> {
	const file = fd.get('file');
	if (file instanceof File && file.size > 0) return file.text();
	return field(fd, 'csv');
}

async function planFor(event: RequestEvent, apply: boolean) {
	const access = await collectionAccess(event);
	const fd = await event.request.formData();
	const text = await csvText(fd);
	if (!text.trim()) return { text, failure: fail(400, { error: 'validation', issues: [] }) };
	const r = await act<ImportPlan>(async () => {
		const input = importInputFromCsv(text);
		const svc = event.locals.app.svc;
		return apply ? applyImport(svc, access, input) : planImport(svc, access, input);
	});
	return r.ok ? { text, plan: r.value } : { text, failure: r.failure };
}

export const actions: Actions = {
	/** Read the file and show what importing it would do. Nothing is written. */
	preview: async (event) => {
		const r = await planFor(event, false);
		return r.plan ? { plan: r.plan, csv: r.text } : r.failure;
	},
	/** Import for real: re-plans the same text and applies it in one transaction. */
	apply: async (event) => {
		const r = await planFor(event, true);
		return r.plan ? { done: r.plan } : r.failure;
	}
};
