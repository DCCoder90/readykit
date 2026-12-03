<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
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
		<button class="primary" type="submit">{m.action_save()}</button>
	</form>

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
