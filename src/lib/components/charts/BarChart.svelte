<!--
	Single-series column chart (counts over time). Inline SVG sized to its container in pixels, so
	text keeps its size at any width. Hover shows the value; the "Show data" table is the
	accessible fallback and holds every value.
-->
<script lang="ts">
	import { fmtCompact, fmtNumber } from '#lib/format.ts';
	import ChartTable from './ChartTable.svelte';
	import { columnPath, edgeTicks, niceScale } from './scale.ts';

	interface Bar {
		key: string;
		/** full label, for the tooltip and the table ("Week of Dec 1") */
		label: string;
		/** short axis label ("Dec 1") */
		tick: string;
		value: number;
	}
	let {
		data,
		caption,
		labelHeader,
		valueHeader,
		height = 180,
		color = 'var(--chart-1)'
	}: {
		data: Bar[];
		caption: string;
		labelHeader: string;
		valueHeader: string;
		height?: number;
		color?: string;
	} = $props();

	const uid = $props.id();
	let width = $state(480);
	let hover: number | null = $state(null);

	const pad = { top: 10, right: 6, bottom: 24, left: 34 };
	const w = $derived(Math.max(width, 160));
	const plotW = $derived(w - pad.left - pad.right);
	const plotH = $derived(height - pad.top - pad.bottom);
	const scale = $derived(niceScale(Math.max(0, ...data.map((d) => d.value))));
	const band = $derived(data.length ? plotW / data.length : plotW);
	const barW = $derived(Math.min(24, Math.max(1, band - 2)));
	const y = (v: number) => pad.top + plotH - (v / scale.max) * plotH;
	const ticks = $derived(edgeTicks(data.length));
	const anchor = (i: number) =>
		i === 0 && data.length > 1 ? 'start' : i === data.length - 1 && i > 0 ? 'end' : 'middle';
	const xOf = (i: number) => pad.left + i * band + band / 2;
	const tip = $derived(hover === null ? null : data[hover]);
</script>

<figure class="chart">
	<div class="plot" bind:clientWidth={width}>
		<svg
			role="img"
			aria-labelledby="{uid}-cap"
			viewBox="0 0 {w} {height}"
			width={w}
			{height}
			onpointerleave={() => (hover = null)}
		>
			{#each scale.ticks as t (t)}
				<line
					class="grid"
					class:base={t === 0}
					x1={pad.left}
					x2={w - pad.right}
					y1={y(t)}
					y2={y(t)}
				/>
				<text class="axis" x={pad.left - 6} y={y(t)} dy="0.32em" text-anchor="end">
					{fmtCompact(t)}
				</text>
			{/each}
			{#each data as d, i (d.key)}
				{@const h = (d.value / scale.max) * plotH}
				{#if h > 0}
					<path
						d={columnPath(xOf(i) - barW / 2, pad.top + plotH - h, barW, h)}
						fill={color}
						class="mark"
						class:dim={hover !== null && hover !== i}
					/>
				{/if}
			{/each}
			{#each ticks as i (i)}
				<text class="axis" x={xOf(i)} y={height - 6} text-anchor={anchor(i)}>{data[i].tick}</text>
			{/each}
			{#each data as d, i (d.key)}
				<rect
					class="hit"
					x={pad.left + i * band}
					y={pad.top}
					width={band}
					height={plotH}
					role="presentation"
					onpointerenter={() => (hover = i)}
				/>
			{/each}
		</svg>
		{#if tip && hover !== null}
			<div
				class="tip"
				style:left="{Math.min(Math.max(xOf(hover), 60), w - 60)}px"
				style:top="{y(tip.value) - 6}px"
				aria-hidden="true"
			>
				<strong>{fmtNumber(tip.value)}</strong>
				<span>{tip.label}</span>
			</div>
		{/if}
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
	.hit {
		fill: transparent;
	}
	.mark {
		transition: opacity 120ms;
	}
	.mark.dim {
		opacity: 0.45;
	}
</style>
