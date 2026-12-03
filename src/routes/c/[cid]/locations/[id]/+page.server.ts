import { redirect } from '@sveltejs/kit';
import {
	deleteLocation,
	getLocation,
	listLocations,
	locationPath
} from '#lib/server/services/locations.ts';
import { listItems } from '#lib/server/services/items.ts';
import { locationTotals } from '#lib/server/services/groups.ts';
import { listAttachments, primaryPhotos } from '#lib/server/services/attachments.ts';
import { act, collectionAccess, guard } from '#lib/server/web.ts';
import { attachmentActions } from '#lib/server/actions.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const access = await collectionAccess(event);
	const svc = event.locals.app.svc;
	const id = event.params.id;
	const location = await guard(() => getLocation(svc, access, id));
	const items = await listItems(svc, access, { locationId: id });
	const children = (await listLocations(svc, access)).filter((l) => l.parent_id === id);
	return {
		location,
		path: await locationPath(svc, access, id),
		children,
		totals: await locationTotals(svc, access, id),
		items,
		photos: Object.fromEntries(await primaryPhotos(svc, access, [id, ...items.map((i) => i.id)])),
		attachments: await listAttachments(svc, access, 'location', id)
	};
};

export const actions: Actions = {
	...attachmentActions,
	delete: async (event) => {
		const access = await collectionAccess(event);
		const loc = await guard(() => getLocation(event.locals.app.svc, access, event.params.id));
		const r = await act(() => deleteLocation(event.locals.app.svc, access, event.params.id));
		if (!r.ok) return r.failure;
		redirect(
			303,
			loc.parent_id
				? `/c/${access.collectionId}/locations/${loc.parent_id}`
				: `/c/${access.collectionId}/locations`
		);
	}
};
