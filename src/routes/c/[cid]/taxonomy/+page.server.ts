import {
	createTaxonomy,
	deleteTaxonomy,
	listTaxonomy,
	updateTaxonomy,
	type TaxonomyKind
} from '#lib/server/services/taxonomy.ts';
import { act, collectionAccess, formObject } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	return {
		categories: await listTaxonomy(svc, access, 'category'),
		tags: await listTaxonomy(svc, access, 'tag')
	};
};

const kindOf = (v: Record<string, unknown>): TaxonomyKind =>
	v.kind === 'tag' ? 'tag' : 'category';

export const actions: Actions = {
	create: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(() => createTaxonomy(event.locals.app.svc, access, kindOf(v), v), v);
		return r.ok ? { ok: true } : r.failure;
	},
	update: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(
			() => updateTaxonomy(event.locals.app.svc, access, kindOf(v), String(v.id), v),
			v
		);
		return r.ok ? { ok: true } : r.failure;
	},
	delete: async (event) => {
		const access = await collectionAccess(event);
		const v = formObject(await event.request.formData());
		const r = await act(() =>
			deleteTaxonomy(event.locals.app.svc, access, kindOf(v), String(v.id))
		);
		return r.ok ? { ok: true } : r.failure;
	}
};
