<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>{m.admin_title()} · {m.app_name()}</title></svelte:head>

<main class="page narrow">
	<p><a href="/">{m.back_home()}</a></p>
	<h1>{m.admin_title()}</h1>
	<FormError error={form?.error} />
	{#if form?.saved}<p class="ok" role="status">{m.saved()}</p>{/if}
	<form method="post" action="?/settings" class="card stack">
		<label class="check">
			<input
				type="checkbox"
				name="registration_open"
				value="1"
				checked={data.settings.registration_open}
			/>{m.admin_registration_open()}
		</label>
		<label class="check">
			<input
				type="checkbox"
				name="open_food_facts"
				value="1"
				checked={data.settings.open_food_facts}
			/>{m.admin_open_food_facts()}
		</label>
		<button class="primary" type="submit">{m.action_save()}</button>
	</form>
	<section class="card stack" data-testid="admin-status">
		<h2>{m.admin_status_title()}</h2>
		{#if data.appUrlMissing}<p class="warn" role="note">{m.app_url_missing()}</p>{/if}
		<dl class="facts">
			<dt>{m.admin_database()}</dt>
			<dd>{data.database === 'postgres' ? 'PostgreSQL' : 'SQLite'}</dd>
			<dt>{m.admin_storage()}</dt>
			<dd>
				<span class="badge {data.storage.ok ? 'ok' : 'overdue'}">
					{data.storage.ok ? m.admin_status_ok() : m.admin_status_problem()}
				</span>
				{data.storage.driver === 's3' ? 'S3' : m.admin_storage_local()} · {data.storage.detail}
			</dd>
			<dt>{m.admin_oidc()}</dt>
			<dd>
				{#if data.oidc}
					{m.admin_oidc_on({ name: data.oidc.name, issuer: data.oidc.issuer })}<br />
					<span class="small">
						{m.admin_oidc_redirect()} <code>{data.oidc.redirectUri}</code>
					</span><br />
					<span class="small">
						{data.oidc.requirement
							? m.admin_oidc_requirement({ rule: data.oidc.requirement })
							: m.admin_oidc_no_requirement()} ·
						{data.oidc.autoRegister ? m.admin_oidc_auto_on() : m.admin_oidc_auto_off()} ·
						{data.oidc.localDisabled ? m.admin_oidc_local_off() : m.admin_oidc_local_on()} ·
						{m.admin_oidc_linked({ count: data.oidc.linkedUsers })}
					</span>
				{:else}
					{m.admin_oidc_off()}
				{/if}
			</dd>
		</dl>
	</section>
	<section class="card stack">
		<h2>{m.admin_backup_title()}</h2>
		<p>{m.admin_backup_body()}</p>
		<p class="actions">
			<a class="btn primary" href="/admin/backup" download data-sveltekit-reload>
				{m.admin_backup_download()}
			</a>
			<a class="btn" href="/admin/restore">{m.admin_restore_link()}</a>
		</p>
	</section>
</main>
