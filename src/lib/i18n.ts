/** Maps service error codes to catalog messages. */
import { m } from '#lib/paraglide/messages.js';

export function errorText(code: string | undefined | null): string {
	switch (code) {
		case 'not_found':
			return m.err_not_found();
		case 'forbidden':
			return m.err_forbidden();
		case 'unauthorized':
			return m.err_unauthorized();
		case 'validation':
			return m.err_validation();
		case 'conflict':
			return m.err_conflict();
		case 'batch_required':
			return m.err_batch_required();
		case 'insufficient_quantity':
			return m.err_insufficient_quantity();
		case 'location_not_empty':
			return m.err_location_not_empty();
		case 'has_trashed_dependents':
			return m.err_has_trashed_dependents();
		case 'last_owner':
			return m.err_last_owner();
		case 'user_not_found':
			return m.err_user_not_found();
		case 'already_member':
			return m.err_already_member();
		case 'file_too_large':
			return m.err_file_too_large();
		case 'file_type_not_allowed':
			return m.err_file_type_not_allowed();
		case 'registration_closed':
			return m.err_registration_closed();
		case 'invalid_backup':
			return m.err_invalid_backup();
		case 'backup_version_unsupported':
			return m.err_backup_version_unsupported();
		case 'instance_not_empty':
			return m.err_instance_not_empty();
		case 'confirmation_mismatch':
			return m.err_confirmation_mismatch();
		case 'feature_disabled':
			return m.err_feature_disabled();
		case 'cycle':
			return m.err_cycle();
		case 'too_many_views':
			return m.err_too_many_views();
		case 'invalid_credentials':
			return m.err_invalid_credentials();
		default:
			return m.err_internal();
	}
}
