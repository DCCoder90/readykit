/**
 * Typed application errors. `code` is a stable machine key; user-facing text for it lives in the
 * message catalog (see #lib/i18n/errors.ts), the API returns `{ error: code, message, issues? }`.
 */
export type ErrorCode =
	| 'not_found'
	| 'forbidden'
	| 'unauthorized'
	| 'validation'
	| 'conflict'
	| 'batch_required'
	| 'insufficient_quantity'
	| 'location_not_empty'
	| 'has_trashed_dependents'
	| 'last_owner'
	| 'user_not_found'
	| 'already_member'
	| 'file_too_large'
	| 'file_type_not_allowed'
	| 'registration_closed'
	| 'invalid_backup'
	| 'backup_version_unsupported'
	| 'instance_not_empty'
	| 'confirmation_mismatch'
	| 'feature_disabled'
	| 'cycle'
	| 'too_many_views';

const STATUS: Record<ErrorCode, number> = {
	not_found: 404,
	forbidden: 403,
	unauthorized: 401,
	validation: 400,
	conflict: 409,
	batch_required: 400,
	insufficient_quantity: 400,
	location_not_empty: 409,
	has_trashed_dependents: 409,
	last_owner: 409,
	user_not_found: 404,
	already_member: 409,
	file_too_large: 413,
	file_type_not_allowed: 415,
	registration_closed: 403,
	invalid_backup: 400,
	backup_version_unsupported: 400,
	instance_not_empty: 409,
	confirmation_mismatch: 400,
	feature_disabled: 403,
	cycle: 400,
	too_many_views: 409
};

export interface Issue {
	path: string;
	message: string;
}

export class AppError extends Error {
	readonly status: number;
	constructor(
		readonly code: ErrorCode,
		message?: string,
		readonly issues: Issue[] = []
	) {
		super(message ?? code);
		this.status = STATUS[code];
	}
}

export const notFound = (what = 'resource') => new AppError('not_found', `${what} not found`);
export const forbidden = (why = 'insufficient role') => new AppError('forbidden', why);
