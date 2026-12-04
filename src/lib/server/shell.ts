/**
 * What the app shell (sidebar, top bar, bottom nav) needs: the user, their collections and the
 * current one, and the user's saved views there. Shared by the `/c/[cid]` layout and the `/settings` and `/admin` layouts.
 */
import type { RequestEvent } from '@sveltejs/kit';
import {
	getCollection,
	listCollectionsForUser,
	type Collection,
	type CollectionSummary
} from './services/collections.ts';
import { canWrite, loadAccess, type Access } from './services/context.ts';
import { listViews, viewHref } from './services/views.ts';
import type { Role } from './db/schema.ts';
import { requireUser, type SessionUser } from './web.ts';
import type { ShellView } from '../views.ts';

/** Cookie with the last collection opened (also used by `/` to pick one). */
export const COLLECTION_COOKIE = 'rk_collection';

type Ev = Pick<RequestEvent, 'locals' | 'url' | 'cookies'>;

export interface ShellData<C extends Collection | null> {
	user: SessionUser;
	collections: CollectionSummary[];
	collection: C;
	role: C extends Collection ? Role : Role | null;
	canWrite: boolean;
	/** The user's saved views in the current collection, with their items-list links. */
	views: ShellView[];
}

/** Inside a collection (`access` from the route). */
export async function shellData(event: Ev, access: Access): Promise<ShellData<Collection>>;
/** Outside a collection: the last collection opened (or the first), if there is one. */
export async function shellData(event: Ev): Promise<ShellData<Collection | null>>;
export async function shellData(
	event: Ev,
	access?: Access
): Promise<ShellData<Collection> | ShellData<Collection | null>> {
	const user = requireUser(event);
	const svc = event.locals.app.svc;
	const collections = await listCollectionsForUser(svc, user.id);
	if (!access) {
		const last = event.cookies.get(COLLECTION_COOKIE);
		const id = collections.find((c) => c.id === last)?.id ?? collections[0]?.id;
		if (id) access = await loadAccess(svc, user.id, id);
	}
	if (!access)
		return { user, collections, collection: null, role: null, canWrite: false, views: [] };
	return {
		user,
		collections,
		collection: await getCollection(svc, access),
		role: access.role,
		canWrite: canWrite(access),
		views: (await listViews(svc, access)).map((v) => ({
			...v,
			href: viewHref(access.collectionId, v.query)
		}))
	};
}
