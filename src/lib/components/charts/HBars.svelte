<!--
	Horizontal bars, one per row, each labelled with its name and one value at the end. Used as
	meters (progress to a target: `max` = 1, track shown) or plain counts (shared `max`).
-->
<script lang="ts">
	import ChartTable from './ChartTable.svelte';

	interface Row {
		key: string;
		label: string;
		value: number;
		/** the value as printed at the bar end */
		display: string;
		/** optional second line under the name (muted) */
		note?: string;
		href?: string;
	}
	let {
		rows,
		caption,
		labelHeader,
		valueHeader,
		max,
		track = false,
		color = 'var(--chart-1)'
	}: {
		rows: Row[];
		/** a one-line summary; optional when a heading next to the chart already says it */
		caption?: string;
		labelHeader: string;
		valueHeader: string;
		/** the full-width value; defaults to the largest row */
		max?: number;
		/** draw the unfilled track (meters) */
		track?: boolean;
		color?: string;
	} = $props();

	const uid = $props.id();
	const top = $derived(max ?? Math.max(1, ...rows.map((r) => r.value)));
	const pct = (v: number) => Math.max(0, Math.min(1, v / top)) * 100;
</script>

<figure class="chart hbars" aria-labelledby={caption ? `${uid}-cap` : undefined}>
	<ul>
		{#each rows as r (r.key)}
			<li>
				<span class="name">
					{#if r.href}<a href={r.href}>{r.label}</a>{:else}{r.label}{/if}
					{#if r.note}<span class="note">{r.note}</span>{/if}
				</span>
				<strong class="val">{r.display}</strong>
				<svg class="bar" width="100%" height="10" aria-hidden="true">
					{#if track}<rect x="0" y="0" width="100%" height="10" rx="5" class="trk" />{/if}
					{#if r.value > 0}
						<rect
							x="0"
							y="0"
							width="{Math.max(pct(r.value), 2)}%"
							height="10"
							rx="5"
							fill={color}
						/>
					{/if}
				</svg>
			</li>
		{/each}
	</ul>
	<figcaption>
		{#if caption}<span id="{uid}-cap">{caption}</span>{/if}
		<ChartTable
			{labelHeader}
			{valueHeader}
			rows={rows.map((r) => ({ key: r.key, label: r.label, value: r.display }))}
		/>
	</figcaption>
</figure>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.7rem;
	}
	li {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.25rem 0.75rem;
		align-items: baseline;
		font-size: 0.875rem;
	}
	.name {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.name a {
		color: inherit;
	}
	.note {
		display: block;
		color: var(--muted);
		font-size: 0.8rem;
	}
	.val {
		font-variant-numeric: tabular-nums;
	}
	.bar {
		grid-column: 1 / -1;
		width: 100%;
		height: 10px;
		display: block;
	}
	.trk {
		fill: var(--grid);
	}
</style>
