<!--
	Donut: one whole split into a few parts (e.g. kits by status). Segments are separated by a
	2px surface gap; the legend names every part with its count, so identity never rests on colour.
-->
<script lang="ts">
	import { fmtNumber, fmtPercent } from '#lib/format.ts';
	import ChartTable from './ChartTable.svelte';
	import { arcPath } from './scale.ts';

	interface Part {
		key: string;
		label: string;
		value: number;
		color: string;
	}
	let {
		data,
		caption,
		centerValue,
		centerLabel,
		labelHeader,
		valueHeader,
		size = 168
	}: {
		data: Part[];
		caption: string;
		centerValue: string;
		centerLabel: string;
		labelHeader: string;
		valueHeader: string;
		size?: number;
	} = $props();

	const uid = $props.id();
	let hover: string | null = $state(null);

	const r = $derived(size / 2 - 2);
	const inner = $derived(r - 22);
	const c = $derived(size / 2);
	const total = $derived(data.reduce((s, d) => s + d.value, 0));
	const shown = $derived(data.filter((d) => d.value > 0));
	const segments = $derived.by(() => {
		let a = 0;
		return shown.map((d) => {
			const a0 = a;
			a += (d.value / total) * 2 * Math.PI;
			return { ...d, a0, a1: a };
		});
	});
</script>

<figure class="chart donut">
	<div class="donut-body">
		<svg
			role="img"
			aria-labelledby="{uid}-cap"
			viewBox="0 0 {size} {size}"
			width={size}
			height={size}
			onpointerleave={() => (hover = null)}
		>
			{#if !total}
				<circle cx={c} cy={c} r={(r + inner) / 2} class="track" stroke-width={r - inner} />
			{:else if segments.length === 1}
				<circle
					cx={c}
					cy={c}
					r={(r + inner) / 2}
					fill="none"
					stroke={segments[0].color}
					stroke-width={r - inner}
					role="presentation"
					onpointerenter={() => (hover = segments[0].key)}
				/>
			{:else}
				{#each segments as s (s.key)}
					<path
						d={arcPath(c, c, r, inner, s.a0, s.a1)}
						fill={s.color}
						class="seg"
						class:dim={hover !== null && hover !== s.key}
						role="presentation"
						onpointerenter={() => (hover = s.key)}
					/>
				{/each}
			{/if}
			<text x={c} y={c - 2} text-anchor="middle" class="center-value">{centerValue}</text>
			<text x={c} y={c + 16} text-anchor="middle" class="axis">{centerLabel}</text>
		</svg>
		<ul class="legend">
			{#each data as d (d.key)}
				<li
					class:dim={hover !== null && hover !== d.key}
					onpointerenter={() => (hover = d.value ? d.key : null)}
					onpointerleave={() => (hover = null)}
				>
					<span class="swatch" style:background={d.color} aria-hidden="true"></span>
					<span class="lbl">{d.label}</span>
					<strong class="val">{fmtNumber(d.value)}</strong>
					{#if total}<span class="pct">{fmtPercent(d.value / total)}</span>{/if}
				</li>
			{/each}
		</ul>
	</div>
	<figcaption>
		<span id="{uid}-cap">{caption}</span>
		<ChartTable
			{labelHeader}
			{valueHeader}
			rows={data.map((d) => ({ key: d.key, label: d.label, value: fmtNumber(d.value) }))}
		/>
	</figcaption>
</figure>

<style>
	.donut-body {
		display: flex;
		align-items: center;
		gap: 1.25rem;
		flex-wrap: wrap;
	}
	.track {
		fill: none;
		stroke: var(--grid);
	}
	.seg {
		stroke: var(--surface);
		stroke-width: 2;
		stroke-linejoin: round;
		transition: opacity 120ms;
	}
	.seg.dim,
	.legend li.dim {
		opacity: 0.45;
	}
	.center-value {
		fill: var(--text);
		font-size: 1.6rem;
		font-weight: 650;
	}
	.legend {
		list-style: none;
		margin: 0;
		padding: 0;
		flex: 1;
		min-width: 9rem;
		display: grid;
		gap: 0.35rem;
	}
	.legend li {
		display: grid;
		grid-template-columns: 0.75rem 1fr auto auto;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.875rem;
		transition: opacity 120ms;
	}
	.swatch {
		width: 0.75rem;
		height: 0.75rem;
		border-radius: 3px;
	}
	.val {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}
	.pct {
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		min-width: 2.5rem;
		text-align: right;
	}
</style>
