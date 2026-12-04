/**
 * Saved views as the browser sees them (sidebar, command palette, landing choices). The service is
 * #lib/server/services/views.ts.
 */

export interface ShellView {
	id: string;
	/** the person's own title (user text, shown as is) */
	name: string;
	/** canonical items-list query string ('' = the unfiltered list) */
	query: string;
	/** the items-list link */
	href: string;
}

/** Landing page values for a saved view are `view:<id>`. */
const LANDING_PREFIX = 'view:';

export const viewLanding = (id: string): string => LANDING_PREFIX + id;

/** The view id in a landing value, or null when it names a page instead. */
export function landingViewId(landing: string): string | null {
	return landing.startsWith(LANDING_PREFIX) && landing.length > LANDING_PREFIX.length
		? landing.slice(LANDING_PREFIX.length)
		: null;
}
