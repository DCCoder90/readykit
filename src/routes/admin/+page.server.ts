import { error, fail } from '@sveltejs/kit';
import { getSettings, setSettings } from '#lib/server/services/instance.ts';
import { requireUser } from '#lib/server/web.ts';
import { OIDC_PROVIDER_ID, oidcRedirectUri } from '#lib/server/auth/oidc.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const user = requireUser(event);
	if (!user.is_instance_admin) error(403, { message: 'forbidden', code: 'forbidden' });
	const { config, svc } = event.locals.app;
	const oidc = config.oidc;
	return {
		settings: await getSettings(svc.db),
		database: svc.dialect,
		appUrlMissing: !config.appUrl,
		storage: { driver: svc.storage.driver, ...(await svc.storage.check()) },
		oidc: oidc
			? {
					issuer: oidc.issuer,
					name: oidc.providerName,
					redirectUri: oidcRedirectUri(config.appUrl ?? event.url.origin), // APP_URL is required with OIDC
					requirement: oidc.requiredClaim ? `${oidc.requiredClaim} = ${oidc.requiredValue}` : null,
					autoRegister: oidc.autoRegister,
					localDisabled: oidc.disableLocalLogin,
					linkedUsers: Number(
						(
							await svc.db
								.selectFrom('accounts')
								.select((eb) => eb.fn.countAll().as('n'))
								.where('provider_id', '=', OIDC_PROVIDER_ID)
								.executeTakeFirstOrThrow()
						).n
					)
				}
			: null
	};
};

export const actions: Actions = {
	settings: async (event) => {
		const user = requireUser(event);
		if (!user.is_instance_admin) return fail(403, { error: 'forbidden' });
		const fd = await event.request.formData();
		await setSettings(event.locals.app.svc, user.id, {
			registration_open: fd.get('registration_open') === '1',
			open_food_facts: fd.get('open_food_facts') === '1'
		});
		return { saved: true };
	}
};
