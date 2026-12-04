/** Collections ("sites" / inventories) and their memberships. */
import { z } from 'zod';
import type { Role, Row } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { newId } from '../ids.ts';
import { assertOwner, nowIso, tx, type Access, type Svc } from './context.ts';
import { recordHistory } from './history.ts';
import { isValidTimeZone } from './time.ts';
import { recomputeDueForCollection } from './inspections.ts';
import { parse, reqText } from './validate.ts';

const tz = z.string().refine(isValidTimeZone, 'unknown time zone');
const unitSystem = z.enum(['metric', 'imperial']);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be HH:MM');

export const collectionInput = z.object({
	name: reqText(100),
	timezone: tz,
	default_unit_system: unitSystem.default('metric')
});

export const collectionPatch = z.object({
	name: reqText(100).optional(),
	timezone: tz.optional(),
	default_unit_system: unitSystem.optional(),
	digest_time: hhmm.optional(),
	digest_days: z.coerce.number().int().min(1).max(365).optional()
});

export type Collection = Row<'collections'>;

export async function createCollection(
	svc: Svc,
	userId: string,
	input: unknown
): Promise<Collection> {
	const data = parse(collectionInput, input);
	return tx(svc, async (s) => {
		const now = nowIso(s);
		const row: Collection = {
			id: newId(),
			name: data.name,
			timezone: data.timezone,
			default_unit_system: data.default_unit_system,
			digest_time: '07:00',
			digest_days: 14,
			last_digest_on: null,
			created_at: now,
			updated_at: now,
			deleted_at: null
		};
		await s.db.insertInto('collections').values(row).execute();
		await s.db
			.insertInto('memberships')
			.values({
				id: newId(),
				collection_id: row.id,
				user_id: userId,
				role: 'owner',
				created_at: now,
				updated_at: now
			})
			.execute();
		await recordHistory(
			s,
			{ collectionId: row.id, userId },
			'collection',
			row.id,
			'create',
			null,
			row
		);
		return row;
	});
}

export interface CollectionSummary {
	id: string;
	name: string;
	role: Role;
	timezone: string;
}

export async function listCollectionsForUser(
	svc: Svc,
	userId: string
): Promise<CollectionSummary[]> {
	return svc.db
		.selectFrom('memberships as m')
		.innerJoin('collections as c', 'c.id', 'm.collection_id')
		.select(['c.id', 'c.name', 'm.role', 'c.timezone'])
		.where('m.user_id', '=', userId)
		.where('c.deleted_at', 'is', null)
		.orderBy('c.name')
		.execute();
}

export async function getCollection(svc: Svc, access: Access): Promise<Collection> {
	return svc.db
		.selectFrom('collections')
		.selectAll()
		.where('id', '=', access.collectionId)
		.executeTakeFirstOrThrow();
}

export async function updateCollection(
	svc: Svc,
	access: Access,
	input: unknown
): Promise<Collection> {
	assertOwner(access);
	const patch = parse(collectionPatch, input);
	return tx(svc, async (s) => {
		const before = await getCollection(s, access);
		await s.db
			.updateTable('collections')
			.set({ ...patch, updated_at: nowIso(s) })
			.where('id', '=', access.collectionId)
			.execute();
		const after = await getCollection(s, access);
		// "never inspected" points are due on the item's created date in the collection's time zone
		if (after.timezone !== before.timezone) await recomputeDueForCollection(s, access.collectionId);
		await recordHistory(s, access, 'collection', access.collectionId, 'update', before, after);
		return after;
	});
}

// ---------------- members ----------------

export interface Member {
	membership_id: string;
	user_id: string;
	name: string;
	email: string;
	role: Role;
}

export async function listMembers(svc: Svc, access: Access): Promise<Member[]> {
	return svc.db
		.selectFrom('memberships as m')
		.innerJoin('users as u', 'u.id', 'm.user_id')
		.select(['m.id as membership_id', 'm.user_id', 'u.name', 'u.email', 'm.role'])
		.where('m.collection_id', '=', access.collectionId)
		.orderBy('u.name')
		.execute();
}

const role = z.enum(['owner', 'editor', 'viewer']);

export async function addMember(svc: Svc, access: Access, input: unknown): Promise<Member> {
	assertOwner(access);
	const data = parse(z.object({ email: z.string().trim().toLowerCase().email(), role }), input);
	return tx(svc, async (s) => {
		const user = await s.db
			.selectFrom('users')
			.select(['id', 'name', 'email'])
			.where('email', '=', data.email)
			.executeTakeFirst();
		if (!user) throw new AppError('user_not_found', 'no user with that email');
		const existing = await s.db
			.selectFrom('memberships')
			.select('id')
			.where('collection_id', '=', access.collectionId)
			.where('user_id', '=', user.id)
			.executeTakeFirst();
		if (existing) throw new AppError('already_member');
		const now = nowIso(s);
		const row = {
			id: newId(),
			collection_id: access.collectionId,
			user_id: user.id,
			role: data.role,
			created_at: now,
			updated_at: now
		};
		await s.db.insertInto('memberships').values(row).execute();
		await recordHistory(s, access, 'membership', row.id, 'create', null, {
			...row,
			email: user.email
		});
		return {
			membership_id: row.id,
			user_id: user.id,
			name: user.name,
			email: user.email,
			role: data.role
		};
	});
}

async function ownerCount(svc: Svc, collectionId: string): Promise<number> {
	const r = await svc.db
		.selectFrom('memberships')
		.select((eb) => eb.fn.countAll<number>().as('n'))
		.where('collection_id', '=', collectionId)
		.where('role', '=', 'owner')
		.executeTakeFirstOrThrow();
	return Number(r.n);
}

export async function setMemberRole(
	svc: Svc,
	access: Access,
	membershipId: string,
	newRole: unknown
): Promise<void> {
	assertOwner(access);
	const r = parse(role, newRole);
	await tx(svc, async (s) => {
		const m = await s.db
			.selectFrom('memberships')
			.selectAll()
			.where('id', '=', membershipId)
			.where('collection_id', '=', access.collectionId)
			.executeTakeFirst();
		if (!m) throw new AppError('not_found', 'membership not found');
		if (m.role === 'owner' && r !== 'owner' && (await ownerCount(s, access.collectionId)) <= 1) {
			throw new AppError('last_owner', 'a collection needs at least one owner');
		}
		await s.db
			.updateTable('memberships')
			.set({ role: r, updated_at: nowIso(s) })
			.where('id', '=', m.id)
			.execute();
		await recordHistory(s, access, 'membership', m.id, 'update', m, { ...m, role: r });
	});
}

export async function removeMember(svc: Svc, access: Access, membershipId: string): Promise<void> {
	assertOwner(access);
	await tx(svc, async (s) => {
		const m = await s.db
			.selectFrom('memberships')
			.selectAll()
			.where('id', '=', membershipId)
			.where('collection_id', '=', access.collectionId)
			.executeTakeFirst();
		if (!m) throw new AppError('not_found', 'membership not found');
		if (m.role === 'owner' && (await ownerCount(s, access.collectionId)) <= 1) {
			throw new AppError('last_owner', 'a collection needs at least one owner');
		}
		await s.db.deleteFrom('memberships').where('id', '=', m.id).execute();
		// API tokens of a removed member stop working for this collection
		await s.db
			.updateTable('api_tokens')
			.set({ revoked_at: nowIso(s) })
			.where('collection_id', '=', access.collectionId)
			.where('user_id', '=', m.user_id)
			.where('revoked_at', 'is', null)
			.execute();
		// and their saved views of it (personal, no history)
		await s.db
			.deleteFrom('saved_views')
			.where('collection_id', '=', access.collectionId)
			.where('user_id', '=', m.user_id)
			.execute();
		await recordHistory(s, access, 'membership', m.id, 'delete', m, null);
	});
}
