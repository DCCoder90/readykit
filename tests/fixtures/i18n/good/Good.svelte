<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	let count = $state(0);
	const unit = 'gal';
</script>

<h1>{m.app_name()}</h1>
<input placeholder={m.app_name()} class="search wide" type="search" />
<button aria-label={m.app_name()} onclick={() => count++}>{count} · {unit}</button>
<!-- i18n-ignore -->
<abbr>gal</abbr>
<p>{count} / 10 — 42%</p>
