import { uuidv7 } from 'uuidv7';
import { randomBytes } from 'node:crypto';

/** UUIDv7 text id (time-ordered). */
export const newId = (): string => uuidv7();

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
/** Short, unambiguous random slug for QR labels (e.g. `/l/k7m2qx9a`). */
export function newSlug(length = 10): string {
	const bytes = randomBytes(length);
	let s = '';
	for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
	return s;
}

/** Random secret token for API/iCal use: `rk_<43 base64url chars>`. */
export function newToken(): string {
	return 'rk_' + randomBytes(32).toString('base64url');
}
