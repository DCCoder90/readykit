/**
 * Cross-site request forgery guard (D-107). SvelteKit's own origin check is turned off
 * (`csrf.trustedOrigins: ['*']` in vite.config.ts) because it also refuses API calls that carry
 * no Content-Type, such as `DELETE /api/v1/…` from curl. This is the same check, applied to every
 * route except /api/v1, which accepts Bearer keys only and never cookies (D-72), so a forged
 * cross-site request has nothing to ride on there.
 */
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** Content types a browser may send cross-site without a CORS preflight (plus none at all). */
const SIMPLE_TYPES = [
	'application/x-www-form-urlencoded',
	'multipart/form-data',
	'text/plain',
	'text/ping'
];

const isSimple = (contentType: string | null): boolean => {
	if (!contentType) return true;
	const type = contentType.split(';')[0].trim().toLowerCase();
	return SIMPLE_TYPES.includes(type);
};

/** Whether `request` is a cross-site form-like write that must be refused. */
export function isCsrfForbidden(request: Request, url: URL): boolean {
	if (!MUTATING.has(request.method)) return false;
	if (url.pathname === '/api/v1' || url.pathname.startsWith('/api/v1/')) return false;
	if (!isSimple(request.headers.get('content-type'))) return false;
	return request.headers.get('origin') !== url.origin;
}

export function csrfForbidden(request: Request): Response {
	const message = `Cross-site ${request.method} form submissions are forbidden`;
	return request.headers.get('accept') === 'application/json'
		? Response.json({ message }, { status: 403 })
		: new Response(message, { status: 403, headers: { 'content-type': 'text/plain' } });
}
