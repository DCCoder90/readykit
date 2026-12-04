<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{m.register_title()} · {m.app_name()}</title></svelte:head>

<main class="page narrow">
	<h1>{data.first ? m.register_first_title() : m.register_title()}</h1>
	{#if data.first}<p class="muted">{m.register_first_body()}</p>{/if}
	{#if !data.open}
		<p class="error">{m.err_registration_closed()}</p>
		<p><a href="/login">{m.login_title()}</a></p>
	{:else}
		<FormError error={form?.error} />
		<form method="post">
			<div class="field">
				<label for="name">{m.field_name()}</label>
				<input id="name" name="name" autocomplete="name" required defaultValue={form?.name ?? ''} />
			</div>
			<div class="field">
				<label for="email">{m.field_email()}</label>
				<input
					id="email"
					name="email"
					type="email"
					autocomplete="email"
					required
					defaultValue={form?.email ?? ''}
				/>
			</div>
			<div class="field">
				<label for="password">
					{m.field_password()} <span class="hint">{m.password_hint()}</span>
				</label>
				<input
					id="password"
					name="password"
					type="password"
					autocomplete="new-password"
					minlength="8"
					required
				/>
			</div>
			<button class="primary" type="submit">{m.register_submit()}</button>
		</form>
		{#if !data.first}<p><a href="/login">{m.register_have_account()}</a></p>{/if}
	{/if}
</main>
