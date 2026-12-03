<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate } from '#lib/format.ts';

	let { nextDue, today, soonDays }: { nextDue: string | null; today: string; soonDays: number } =
		$props();
	const soonLimit = $derived(
		new Date(Date.parse(today + 'T00:00:00Z') + soonDays * 86_400_000).toISOString().slice(0, 10)
	);
	const state = $derived(
		!nextDue
			? 'none'
			: nextDue < today
				? 'overdue'
				: nextDue === today
					? 'due'
					: nextDue <= soonLimit
						? 'soon'
						: 'ok'
	);
</script>

{#if state === 'overdue'}
	<span class="badge overdue">{m.due_overdue({ date: fmtDate(nextDue) })}</span>
{:else if state === 'due'}
	<span class="badge due">{m.due_today()}</span>
{:else if state === 'soon'}
	<span class="badge due">{m.due_on({ date: fmtDate(nextDue) })}</span>
{:else if state === 'ok'}
	<span class="badge ok">{m.due_on({ date: fmtDate(nextDue) })}</span>
{:else}
	<span class="badge">{m.due_nothing()}</span>
{/if}
