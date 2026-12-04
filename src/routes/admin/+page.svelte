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
