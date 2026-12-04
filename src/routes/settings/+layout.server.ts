import { shellData } from '#lib/server/shell.ts';
import type { LayoutServerLoad } from './$types';

/** The app shell around account pages (the last collection opened, if any). */
export const load: LayoutServerLoad = (event) => shellData(event);
