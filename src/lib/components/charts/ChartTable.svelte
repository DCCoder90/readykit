<!-- The "Show data" fallback under every chart: the same values as a plain table. -->
<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';

	let {
		labelHeader,
		valueHeader,
		rows
	}: {
		labelHeader: string;
		valueHeader: string;
		rows: { key: string; label: string; value: string }[];
	} = $props();
</script>

<details class="chart-data">
	<summary>{m.chart_show_data()}</summary>
	<table>
		<thead>
			<tr><th scope="col">{labelHeader}</th><th scope="col" class="num">{valueHeader}</th></tr>
		</thead>
		<tbody>
			{#each rows as r (r.key)}
				<tr><th scope="row">{r.label}</th><td class="num">{r.value}</td></tr>
			{/each}
		</tbody>
	</table>
</details>
