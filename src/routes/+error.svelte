<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { errorText } from '#lib/i18n.ts';
</script>

<svelte:head><title>{m.error_title()} · {m.app_name()}</title></svelte:head>

<main class="page narrow">
	<h1>{m.error_title()}</h1>
	<p>{errorText(page.error?.code ?? page.error?.message)}</p>
	<p><a href="/">{m.back_home()}</a></p>
</main>
