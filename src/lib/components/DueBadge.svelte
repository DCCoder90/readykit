<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate } from '#lib/format.ts';
	import { dueState } from '#lib/dates.ts';

	let { nextDue, today, soonDays }: { nextDue: string | null; today: string; soonDays: number } =
		$props();
	const state = $derived(dueState(nextDue, today, soonDays));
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
