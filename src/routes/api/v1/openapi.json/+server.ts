import { json } from '@sveltejs/kit';
import { openApiDocument } from '#lib/server/openapi.ts';
import type { RequestHandler } from './$types';

/** Public: the API description (no data). */
export const GET: RequestHandler = () => json(openApiDocument());
