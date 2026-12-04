<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
</script>

<svelte:head><title>{m.login_title()} · {m.app_name()}</title></svelte:head>

<main class="page narrow">
	<h1>{m.login_title()}</h1>
	<p class="muted">{m.app_tagline()}</p>
	{#if data.restored}<p class="notice" role="status">{m.login_restored()}</p>{/if}
	<FormError error={form?.error} />
	{#if data.ssoError}
		<p class="error" role="alert">
			{data.ssoError === 'denied'
				? m.login_sso_denied()
				: data.ssoError === 'no_account'
					? m.login_sso_no_account()
					: data.ssoError === 'not_linked'
						? m.login_sso_not_linked()
						: m.login_sso_failed()}
		</p>
	{/if}
	{#if !data.oidc?.localDisabled}
		<form method="post" onsubmit={() => (busy = true)}>
			<div class="field">
				<label for="email">{m.field_email()}</label>
				<input
					id="email"
					name="email"
					type="email"
					autocomplete="username"
					required
					defaultValue={form?.email ?? ''}
				/>
			</div>
			<div class="field">
				<label for="password">{m.field_password()}</label>
				<input
					id="password"
					name="password"
					type="password"
					autocomplete="current-password"
					required
				/>
			</div>
			<button class="primary" type="submit" disabled={busy}>{m.login_submit()}</button>
		</form>
	{/if}
	{#if data.oidc}
		<form method="get" action="/sso/start" class="actions" data-sveltekit-reload>
			<input type="hidden" name="next" value={data.next} />
			<button type="submit">{m.login_with_sso({ provider: data.oidc.name })}</button>
		</form>
	{/if}
	{#if data.registrationOpen}
		<p><a href="/register">{m.login_register_link()}</a></p>
	{/if}
</main>
