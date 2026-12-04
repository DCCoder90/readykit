/** Per-user UI preferences (users.prefs). Personal: no collection, no history. */
import { mergePrefs, parsePrefs, prefsPatchSchema, type Prefs } from '../../prefs.ts';
import { AppError } from '../errors.ts';
import { nowIso, tx, type Svc } from './context.ts';
import { parse } from './validate.ts';

/** The user's prefs, every missing or broken field filled with its default. */
export async function getPrefs(svc: Svc, userId: string): Promise<Prefs> {
	const row = await svc.db
		.selectFrom('users')
		.select('prefs')
		.where('id', '=', userId)
		.executeTakeFirst();
	if (!row) throw new AppError('not_found', 'user not found');
	return parsePrefs(row.prefs);
}

/** Validates `patch` (strictly), merges it over the stored prefs and writes the result. */
export async function updatePrefs(svc: Svc, userId: string, patch: unknown): Promise<Prefs> {
	const change = parse(prefsPatchSchema, patch);
	return tx(svc, async (s) => {
		const next = mergePrefs(await getPrefs(s, userId), change);
		await s.db
			.updateTable('users')
			.set({ prefs: JSON.stringify(next), updated_at: nowIso(s) })
			.where('id', '=', userId)
			.execute();
		return next;
	});
}
