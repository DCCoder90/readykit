<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import { fmtDateTime } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let notifierType = $state<'ntfy' | 'webhook' | 'apprise'>('ntfy');
	const notifierTypeLabel = (t: string) =>
		t === 'webhook'
			? m.notifier_type_webhook()
			: t === 'apprise'
				? m.notifier_type_apprise()
				: m.notifier_type_ntfy();
	const urlHint = (t: string) =>
		t === 'webhook'
			? m.notifier_url_hint_webhook()
			: t === 'apprise'
				? m.notifier_url_hint_apprise()
				: m.notifier_url_hint_ntfy();
	const roleLabel = (r: string) =>
		r === 'owner' ? m.role_owner() : r === 'editor' ? m.role_editor() : m.role_viewer();
</script>

<svelte:head><title>{m.collection_settings()} · {data.collection.name}</title></svelte:head>

<main class="page narrow">
	<h1>{m.collection_settings()}</h1>
	<FormError error={form?.error} issues={form?.issues} />
	{#if form && 'saved' in form}<p class="ok" role="status">{m.saved()}</p>{/if}
	<form method="post" action="?/update" use:enhance class="card stack">
		<div class="field">
			<label for="name">{m.field_name()}</label>
			<input id="name" name="name" required defaultValue={data.collection.name} />
		</div>
		<div class="field">
			<label for="timezone">{m.field_timezone()}</label>
			<select id="timezone" name="timezone" value={data.collection.timezone}>
				{#each data.timezones as tz (tz)}<option value={tz}>{tz}</option>{/each}
			</select>
		</div>
		<div class="field">
			<label for="dus">{m.field_unit_system()}</label>
			<select id="dus" name="default_unit_system" value={data.collection.default_unit_system}>
				<option value="metric">{m.unit_system_metric()}</option>
				<option value="imperial">{m.unit_system_imperial()}</option>
			</select>
		</div>
		<div class="field">
			<label for="digest_days">
				{m.field_soon_window()} <span class="hint">{m.field_soon_window_hint()}</span>
			</label>
			<input
				id="digest_days"
				name="digest_days"
				inputmode="numeric"
				required
				defaultValue={String(data.collection.digest_days)}
			/>
		</div>
		<div class="field">
			<label for="digest_time">
				{m.field_digest_time()} <span class="hint">{m.field_digest_time_hint()}</span>
			</label>
			<input
				id="digest_time"
				name="digest_time"
				type="time"
				required
				defaultValue={data.collection.digest_time}
			/>
		</div>
		<button class="primary" type="submit">{m.action_save()}</button>
	</form>

	<h2>{m.notifiers_title()}</h2>
	<p class="small muted">{m.notifiers_intro()}</p>
	{#if form && 'tested' in form && form.tested}
		{#if form.tested.sent}<p class="ok" role="status">{m.notifier_test_sent()}</p>
		{:else}<p class="error" role="alert">
				{m.notifier_test_failed({ error: form.tested.error ?? '' })}
			</p>{/if}
	{/if}
	{#if data.appUrlMissing}<p class="warn" role="note">{m.app_url_missing()}</p>{/if}
	<ul class="list" data-testid="notifiers">
		{#each data.notifiers as n (n.id)}
			<li class="stack">
				<div>
					<strong>{n.name}</strong>
					<span class="small muted">{notifierTypeLabel(n.type)} · {n.url}</span>
					{#if !n.enabled}<span class="badge">{m.notifier_disabled()}</span>{/if}
				</div>
				<div class="small muted">
					{m.notifier_lead_days({ days: n.lead_days })}
					{#if n.last_sent_at}
						· {m.notifier_last_sent({ when: fmtDateTime(n.last_sent_at) })}{/if}
				</div>
				{#if n.last_error}<p class="error small">
						{m.notifier_last_error({ error: n.last_error })}
					</p>{/if}
				<div class="row">
					<form method="post" action="?/testNotifier" use:enhance>
						<input type="hidden" name="id" value={n.id} />
						<button type="submit">{m.notifier_test()}</button>
					</form>
					<form method="post" action="?/toggleNotifier" use:enhance>
						<input type="hidden" name="id" value={n.id} />
						<input type="hidden" name="enabled" value={n.enabled ? '0' : '1'} />
						<button type="submit">{n.enabled ? m.notifier_disable() : m.notifier_enable()}</button>
					</form>
					<form method="post" action="?/deleteNotifier" use:enhance>
						<input type="hidden" name="id" value={n.id} />
						<button
							type="submit"
							class="danger"
							aria-label={m.notifier_delete_label({ name: n.name })}
						>
							{m.action_delete()}
						</button>
					</form>
				</div>
			</li>
		{:else}
			<li class="muted">{m.notifiers_none()}</li>
		{/each}
	</ul>
	<details class="card" open={data.notifiers.length === 0}>
		<summary>{m.notifier_add()}</summary>
		<form method="post" action="?/addNotifier" use:enhance class="stack">
			<div class="field">
				<label for="n-type">{m.notifier_type()}</label>
				<select id="n-type" name="type" bind:value={notifierType}>
					<option value="ntfy">{m.notifier_type_ntfy()}</option>
					<option value="webhook">{m.notifier_type_webhook()}</option>
					<option value="apprise">{m.notifier_type_apprise()}</option>
				</select>
			</div>
			<div class="field">
				<label for="n-name">{m.field_name()}</label>
				<input id="n-name" name="name" required />
			</div>
			<div class="field">
				<label for="n-url">
					{m.notifier_url()} <span class="hint">{urlHint(notifierType)}</span>
				</label>
				<input id="n-url" name="url" type="url" required inputmode="url" />
			</div>
			{#if notifierType === 'webhook'}
				<div class="field">
					<label for="n-secret">
						{m.notifier_secret()} <span class="hint">{m.notifier_secret_hint()}</span>
					</label>
					<input id="n-secret" name="secret" autocomplete="off" />
				</div>
			{:else if notifierType === 'ntfy'}
				<div class="field">
					<label for="n-token">{m.notifier_token()} <span class="hint">{m.optional()}</span></label>
					<input id="n-token" name="token" autocomplete="off" />
				</div>
			{:else}
				<div class="field">
					<label for="n-tag">{m.notifier_tag()} <span class="hint">{m.optional()}</span></label>
					<input id="n-tag" name="tag" />
				</div>
			{/if}
			<div class="field">
				<label for="n-lead">
					{m.notifier_lead()} <span class="hint">{m.notifier_lead_hint()}</span>
				</label>
				<input
					id="n-lead"
					name="lead_days"
					inputmode="numeric"
					defaultValue={String(data.collection.digest_days)}
					required
				/>
			</div>
			<input type="hidden" name="enabled" value="1" />
			<button class="primary" type="submit">{m.notifier_add()}</button>
		</form>
	</details>

	<h2>{m.members_title()}</h2>
	<ul class="list" data-testid="members">
		{#each data.members as mem (mem.membership_id)}
			<li>
				<div><strong>{mem.name}</strong> <span class="small muted">{mem.email}</span></div>
				<div class="row">
					<form method="post" action="?/setRole" use:enhance class="row">
						<input type="hidden" name="membership_id" value={mem.membership_id} />
						<label class="visually-hidden" for="role-{mem.membership_id}">{m.field_role()}</label>
						<select id="role-{mem.membership_id}" name="role" value={mem.role}>
							<option value="owner">{m.role_owner()}</option>
							<option value="editor">{m.role_editor()}</option>
							<option value="viewer">{m.role_viewer()}</option>
						</select>
						<button type="submit">{m.action_save()}</button>
					</form>
					<form method="post" action="?/removeMember" use:enhance>
						<input type="hidden" name="membership_id" value={mem.membership_id} />
						<button
							type="submit"
							class="danger"
							aria-label={m.member_remove_label({ name: mem.name, role: roleLabel(mem.role) })}
						>
							{m.member_remove()}
						</button>
					</form>
				</div>
			</li>
		{/each}
	</ul>
	<form method="post" action="?/addMember" use:enhance class="card stack">
		<p class="small muted">{m.member_add_hint()}</p>
		<div class="field">
			<label for="member-email">{m.field_email()}</label>
			<input id="member-email" name="email" type="email" required />
		</div>
		<div class="field">
			<label for="member-role">{m.field_role()}</label>
			<select id="member-role" name="role">
				<option value="editor">{m.role_editor()}</option>
				<option value="viewer">{m.role_viewer()}</option>
				<option value="owner">{m.role_owner()}</option>
			</select>
		</div>
		<button class="primary" type="submit">{m.member_add()}</button>
	</form>
</main>
