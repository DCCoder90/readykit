import { error, redirect } from '@sveltejs/kit';
import { createTemplate } from '#lib/server/services/templates.ts';
import { listTaxonomy } from '#lib/server/services/taxonomy.ts';
import { canWrite } from '#lib/server/services/context.ts';
import { act, collectionAccess } from '#lib/server/web.ts';
import { templateFromForm } from '#lib/server/template-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	if (!canWrite(access)) error(403, { message: 'forbidden', code: 'forbidden' });
	const svc = event.locals.app.svc;
	return {
		tags: await listTaxonomy(svc, access, 'tag'),
		categories: await listTaxonomy(svc, access, 'category')
	};
};

export const actions: Actions = {
	default: async (event) => {
		const access = await collectionAccess(event);
		const values = templateFromForm(await event.request.formData());
		const r = await act(() => createTemplate(event.locals.app.svc, access, values), values);
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/templates/${r.value.id}`);
	}
};
