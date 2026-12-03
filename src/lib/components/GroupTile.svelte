<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtNumber, fmtPercent } from '#lib/format.ts';

	let {
		href,
		name,
		total,
		target,
		progress,
		days
	}: {
		href: string;
		name: string;
		total: { amount: number; unit: string };
		target: { amount: number; unit: string } | null;
		progress: number | null;
		days: number | null;
	} = $props();
</script>

<a class="card tile" {href} data-testid="group-tile">
	<span class="name">{name}</span>
	<strong class="total">{fmtNumber(total.amount)} {total.unit}</strong>
	{#if target && progress !== null}
		<progress max="1" value={Math.min(progress, 1)} aria-label={m.group_progress()}></progress>
		<span class="small muted">
			{m.group_of_target({
				percent: fmtPercent(progress),
				target: `${fmtNumber(target.amount)} ${target.unit}`
			})}
		</span>
	{/if}
	{#if days !== null}
		<span class="small">
			{m.group_days_of_supply({ days: fmtNumber(Math.floor(days * 10) / 10) })}
		</span>
	{/if}
</a>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		color: inherit;
		text-decoration: none;
	}
	.total {
		font-size: 1.4rem;
	}
	progress {
		width: 100%;
	}
</style>
