import { redirect } from '@sveltejs/kit';
import { deleteTemplate, getTemplate, updateTemplate } from '#lib/server/services/templates.ts';
import { listTaxonomy } from '#lib/server/services/taxonomy.ts';
import { act, collectionAccess, guard } from '#lib/server/web.ts';
import { templateFromForm } from '#lib/server/template-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const template = await guard(() => getTemplate(svc, access, event.params.tid));
	const kits = await svc.db
		.selectFrom('items')
		.select(['id', 'name'])
		.where('kit_template_id', '=', template.id)
		.where('deleted_at', 'is', null)
		.orderBy('name')
		.execute();
	return {
		template,
		kits,
		tags: await listTaxonomy(svc, access, 'tag'),
		categories: await listTaxonomy(svc, access, 'category')
	};
};

export const actions: Actions = {
	update: async (event) => {
		const access = await collectionAccess(event);
		const values = templateFromForm(await event.request.formData());
		const r = await act(
			() => updateTemplate(event.locals.app.svc, access, event.params.tid, values),
			values
		);
		return r.ok ? { ok: true, saved: true } : r.failure;
	},
	delete: async (event) => {
		const access = await collectionAccess(event);
		const r = await act(() => deleteTemplate(event.locals.app.svc, access, event.params.tid));
		if (!r.ok) return r.failure;
		redirect(303, `/c/${access.collectionId}/templates`);
	}
};
