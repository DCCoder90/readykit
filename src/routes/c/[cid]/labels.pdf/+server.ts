import { locationLabels, renderLabelSheet } from '#lib/server/labels.ts';
import { locationTree } from '#lib/server/services/locations.ts';
import { collectionAccess } from '#lib/server/web.ts';
import type { RequestHandler } from './$types';

/** QR label sheet for the chosen locations (`?location=<id>` repeated; none = all). */
export const GET: RequestHandler = async (event) => {
	const access = await collectionAccess(event);
	const { svc, config } = event.locals.app;
	const p = event.url.searchParams;
	const paper = p.get('paper') === 'a4' ? 'a4' : 'letter';
	const collection = await svc.db
		.selectFrom('collections')
		.select('name')
		.where('id', '=', access.collectionId)
		.executeTakeFirstOrThrow();
	const labels = locationLabels(
		await locationTree(svc, access),
		p.getAll('location'),
		config.appUrl ?? event.url.origin
	);
	const pdf = await renderLabelSheet(labels, { paper, title: `${collection.name} labels` });
	return new Response(new Uint8Array(pdf), {
		headers: {
			'content-type': 'application/pdf',
			'content-disposition': 'inline; filename="readykit-labels.pdf"',
			'cache-control': 'private, no-store'
		}
	});
};
