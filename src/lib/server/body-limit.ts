/**
 * Request body limits per route. adapter-node's global BODY_SIZE_LIMIT (default 512 KB) is lifted in
 * server.js, so attachment uploads up to UPLOAD_MAX_MB and backup restores up to RESTORE_MAX_MB work;
 * everything else stays small. Enforced in hooks.server.ts before any route reads the body.
 */
import { AppError } from './errors.ts';

export const FORM_MAX_BYTES = 1024 * 1024;
/** room for the multipart envelope around an uploaded file */
const MULTIPART_OVERHEAD = 256 * 1024;

export const RESTORE_PATH = '/admin/restore/upload';
const UPLOAD_PATH = /^\/c\/[^/]+\/attachments\/?$/;
/** CSV imports: the web page and the API (D-108) */
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
const IMPORT_PATH = /^(\/c\/[^/]+\/items\/import|\/api\/v1\/collections\/[^/]+\/import)\/?$/;

export function bodyLimitFor(
	pathname: string,
	limits: { uploadMaxBytes: number; restoreMaxBytes: number }
): number {
	if (UPLOAD_PATH.test(pathname)) return limits.uploadMaxBytes + MULTIPART_OVERHEAD;
	if (pathname === RESTORE_PATH) return limits.restoreMaxBytes;
	if (IMPORT_PATH.test(pathname)) return IMPORT_MAX_BYTES;
	return FORM_MAX_BYTES;
}

export const tooLarge = () =>
	new Response(JSON.stringify({ error: 'file_too_large' }), {
		status: 413,
		headers: { 'content-type': 'application/json' }
	});

/**
 * Returns a 413 response when the declared length is over `max`; otherwise a request whose body
 * stream fails once more than `max` bytes arrive (covers chunked uploads without a length).
 */
export function limitBody(request: Request, max: number): Request | Response {
	const declared = request.headers.get('content-length');
	if (declared !== null && Number(declared) > max) return tooLarge();
	if (!request.body) return request;
	let seen = 0;
	const limited = request.body.pipeThrough(
		new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, controller) {
				seen += chunk.byteLength;
				if (seen > max) controller.error(new AppError('file_too_large', 'request body too large'));
				else controller.enqueue(chunk);
			}
		})
	);
	// `duplex` is required by Node's fetch for streamed request bodies (not yet in the DOM typings)
	return new Request(request, { body: limited, duplex: 'half' } as RequestInit);
}
