import { updatePrefs } from '#lib/server/services/prefs.ts';
import { act, field, requireUser } from '#lib/server/web.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => ({ prefs: requireUser(event).prefs });

export const actions: Actions = {
	save: async (event) => {
		const user = requireUser(event);
		const fd = await event.request.formData();
		const accent = field(fd, 'accent');
		const patch = {
			theme: field(fd, 'theme'),
			density: field(fd, 'density'),
			accent: accent === 'custom' ? field(fd, 'custom_accent') : accent
		};
		const r = await act(() => updatePrefs(event.locals.app.svc, user.id, patch), patch);
		return r.ok ? { applied: true } : r.failure;
	}
};
