<!--
	A tiny trend line for a stat tile: 2px line, a 10% area wash and an end dot. No axes; `label`
	says what it shows (the tile next to it carries the number).
-->
<script lang="ts">
	let {
		values,
		label,
		width = 96,
		height = 28,
		color = 'var(--chart-1)'
	}: {
		values: number[];
		label: string;
		width?: number;
		height?: number;
		color?: string;
	} = $props();

	const pad = 4;
	const max = $derived(Math.max(1, ...values));
	const pts = $derived(
		values.map((v, i) => [
			pad +
				(values.length > 1 ? (i / (values.length - 1)) * (width - 2 * pad) : (width - 2 * pad) / 2),
			height - pad - (v / max) * (height - 2 * pad)
		])
	);
	const line = $derived(pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(''));
	const area = $derived(
		pts.length
			? `${line}L${pts[pts.length - 1][0]},${height - pad}L${pts[0][0]},${height - pad}Z`
			: ''
	);
	const last = $derived(pts[pts.length - 1]);
</script>

{#if values.length > 1}
	<svg class="spark" role="img" aria-label={label} viewBox="0 0 {width} {height}" {width} {height}>
		<path d={area} fill={color} opacity="0.1" />
		<path
			d={line}
			fill="none"
			stroke={color}
			stroke-width="2"
			stroke-linejoin="round"
			stroke-linecap="round"
		/>
		<circle
			cx={last[0]}
			cy={last[1]}
			r="3.5"
			fill={color}
			stroke="var(--surface)"
			stroke-width="2"
		/>
	</svg>
{/if}

<style>
	.spark {
		display: block;
		overflow: visible;
	}
</style>
