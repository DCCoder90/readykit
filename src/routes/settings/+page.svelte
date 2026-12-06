<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import FormError from '#lib/components/FormError.svelte';
	import { fmtDateTime } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const calendarUrl = (token: string) => `${data.origin}/ical/${token}.ics`;
	const scopeLabel = (s: string) => (s === 'write' ? m.token_scope_write() : m.token_scope_read());
</script>

<svelte:head><title>{m.user_settings()} · {m.app_name()}</title></svelte:head>

<main class="page narrow">
	<p><a href="/">{m.back_home()}</a></p>
	<h1>{m.user_settings()}</h1>
	<p><a href="/settings/appearance">{m.appearance_title()}</a></p>
	<FormError error={form?.error} issues={form?.issues} />
	{#if form && 'saved' in form}<p class="ok" role="status">{m.saved()}</p>{/if}
	<form method="post" action="?/profile" class="card stack">
		<div class="field">
			<label for="name">{m.field_name()}</label>
			<input id="name" name="name" required defaultValue={data.me.name} />
		</div>
		<div class="field">
			<label for="unit_system">{m.field_unit_system()}</label>
			<select id="unit_system" name="unit_system" value={data.me.unit_system}>
				<option value="metric">{m.unit_system_metric()}</option>
				<option value="imperial">{m.unit_system_imperial()}</option>
			</select>
		</div>
		<button class="primary" type="submit">{m.action_save()}</button>
	</form>

	{#if data.sso}
		<h2>{m.sso_title()}</h2>
		<section class="card stack" data-testid="sso">
			{#if data.sso.justLinked}<p class="ok" role="status">{m.sso_linked_now()}</p>{/if}
			{#if data.sso.error}<p class="error" role="alert">{m.sso_link_failed()}</p>{/if}
			{#if data.sso.linked}
				<p>{m.sso_linked({ provider: data.sso.name })}</p>
			{:else}
				<p>{m.sso_not_linked({ provider: data.sso.name })}</p>
				<p>
					<a class="btn" href="/sso/link" data-sveltekit-reload>
						{m.sso_connect({ provider: data.sso.name })}
					</a>
				</p>
			{/if}
		</section>
	{/if}

	<h2>{m.calendar_title()}</h2>
	<p class="small muted">{m.calendar_intro()}</p>
	<ul class="list" data-testid="calendars">
		{#each data.collections as c (c.id)}
			<li class="stack">
				<strong>{c.name}</strong>
				{#if form && 'calendar' in form && form.calendar?.collection_id === c.id}
					<p class="notice" role="status">{m.calendar_copy_now()}</p>
					<input
						readonly
						aria-label={m.calendar_url_label({ name: c.name })}
						value={calendarUrl(form.calendar.token)}
						data-testid="calendar-url"
						onfocus={(e) => e.currentTarget.select()}
					/>
				{:else if c.calendar}
					<span class="small muted">
						{m.calendar_active({ when: fmtDateTime(c.calendar.created_at) })}
					</span>
				{/if}
				<div class="row">
					<form method="post" action="?/resetCalendar" use:enhance>
						<input type="hidden" name="collection_id" value={c.id} />
						<button type="submit">{c.calendar ? m.calendar_reset() : m.calendar_create()}</button>
					</form>
					{#if c.calendar}
						<form method="post" action="?/revokeCalendar" use:enhance>
							<input type="hidden" name="collection_id" value={c.id} />
							<button type="submit" class="danger">{m.calendar_off()}</button>
						</form>
					{/if}
				</div>
			</li>
		{/each}
	</ul>

	<h2>{m.tokens_title()}</h2>
	<p class="small muted">{m.tokens_intro()} <a href="/api/v1/openapi.json">{m.tokens_docs()}</a></p>
	{#if form && 'newToken' in form && form.newToken}
		<div class="notice stack" role="status">
			<p>{m.token_copy_now({ name: form.newToken.name })}</p>
			<input
				readonly
				aria-label={m.token_value()}
				value={form.newToken.token}
				data-testid="new-token"
				onfocus={(e) => e.currentTarget.select()}
			/>
		</div>
	{/if}
	<ul class="list" data-testid="tokens">
		{#each data.accountTokens as t (t.id)}
			<li>
				<div>
					<strong>{t.name}</strong>
					<span class="small muted">{m.token_all_collections()} · {scopeLabel(t.scope)}</span>
					<div class="small muted">
						{t.last_used_at
							? m.token_last_used({ when: fmtDateTime(t.last_used_at) })
							: m.token_never_used()}
					</div>
				</div>
				<form method="post" action="?/revokeToken" use:enhance>
					<input type="hidden" name="collection_id" value="all" />
					<input type="hidden" name="id" value={t.id} />
					<button type="submit" class="danger" aria-label={m.token_revoke_label({ name: t.name })}>
						{m.token_revoke()}
					</button>
				</form>
			</li>
		{/each}
		{#each data.collections as c (c.id)}
			{#each c.tokens as t (t.id)}
				<li>
					<div>
						<strong>{t.name}</strong>
						<span class="small muted">{c.name} · {scopeLabel(t.scope)}</span>
						<div class="small muted">
							{t.last_used_at
								? m.token_last_used({ when: fmtDateTime(t.last_used_at) })
								: m.token_never_used()}
						</div>
					</div>
					<form method="post" action="?/revokeToken" use:enhance>
						<input type="hidden" name="collection_id" value={c.id} />
						<input type="hidden" name="id" value={t.id} />
						<button
							type="submit"
							class="danger"
							aria-label={m.token_revoke_label({ name: t.name })}
						>
							{m.token_revoke()}
						</button>
					</form>
				</li>
			{/each}
		{/each}
	</ul>
	{#if data.collections.length}
		<form method="post" action="?/createToken" use:enhance class="card stack">
			<div class="field">
				<label for="t-collection">{m.token_collection()}</label>
				<select id="t-collection" name="collection_id">
					{#each data.collections as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
					<option value="all">{m.token_all_collections()}</option>
				</select>
			</div>
			<div class="field">
				<label for="t-name">{m.field_name()}</label>
				<input id="t-name" name="name" required placeholder={m.token_name_placeholder()} />
			</div>
			<div class="field">
				<label for="t-scope">{m.token_scope()}</label>
				<select id="t-scope" name="scope">
					<option value="read">{m.token_scope_read()}</option>
					<option value="write">{m.token_scope_write()}</option>
				</select>
			</div>
			<button class="primary" type="submit">{m.token_create()}</button>
		</form>
	{/if}
</main>
