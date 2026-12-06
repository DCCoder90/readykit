<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { fmtCompact, fmtDate, fmtDayMonth, fmtNumber, fmtPercent } from '#lib/format.ts';
	import { kitStateClass, kitStateText, reasonText } from '#lib/labels.ts';
	import type { WidgetId } from '#lib/dashboard/widgets.ts';
	import GroupTile from '#lib/components/GroupTile.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import BarChart from '#lib/components/charts/BarChart.svelte';
	import Donut from '#lib/components/charts/Donut.svelte';
	import HBars from '#lib/components/charts/HBars.svelte';
	import Sparkline from '#lib/components/charts/Sparkline.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
	const d = $derived(data.dash);
	const s = $derived(data.stats);
	const empty = $derived(
		!d.overdue.length &&
			!d.dueSoon.length &&
			!d.expiring.length &&
			!d.rotateSoon.length &&
			!d.restock.length &&
			!d.needsFirstTest.length &&
			!d.kits.length
	);

	const WIDGET_LABELS: Record<WidgetId, () => string> = {
		kpis: m.dash_w_kpis,
		attention: m.dash_w_attention,
		readiness: m.dash_w_readiness,
		expiry_chart: m.dash_w_expiry_chart,
		kit_donut: m.dash_w_kit_donut,
		usage_chart: m.dash_w_usage_chart,
		groups: m.dash_w_groups,
		expiring: m.dash_w_expiring,
		rotate: m.dash_w_rotate,
		restock: m.dash_w_restock,
		first_test: m.dash_w_first_test
	};
	const visible = $derived(data.widgets.filter((w) => !w.hidden));
	const shown = (id: WidgetId) => visible.some((w) => w.id === id);
	const PERIODS = [
		{ days: 30, label: m.dash_period_30 },
		{ days: 90, label: m.dash_period_90 },
		{ days: 365, label: m.dash_period_365 }
	] as const;

	/** The items list filtered to an attention list, when it has anything on it. */
	const attention = (n: number, kind: 'overdue' | 'due_soon' | 'expiring' | 'restock') =>
		n > 0 ? `${base}/items?attention=${kind}` : undefined;
	type Tone = 'overdue' | 'due' | 'expired' | 'incomplete' | undefined;
	interface Tile {
		key: string;
		label: string;
		value: number;
		href?: string;
		tone?: Tone;
		spark?: number[];
		sparkLabel?: string;
	}
	const tiles = $derived.by((): Tile[] => {
		const c = s?.counts;
		if (!c) return [];
		const out: Tile[] = [
			{ key: 'items', label: m.dash_kpi_items(), value: c.items, href: `${base}/items` },
			{
				key: 'overdue',
				label: m.dash_kpi_overdue(),
				value: c.overdue,
				href: attention(c.overdue, 'overdue'),
				tone: c.overdue ? 'overdue' : undefined
			},
			{
				key: 'due_soon',
				label: m.dash_kpi_due_soon(),
				value: c.due_soon,
				href: attention(c.due_soon, 'due_soon'),
				tone: c.due_soon ? 'due' : undefined
			},
			{
				key: 'expiring',
				label: m.dash_kpi_expiring(),
				value: c.expiring,
				href: attention(c.expiring, 'expiring'),
				tone: c.expiring ? 'expired' : undefined
			},
			{
				key: 'restock',
				label: m.dash_kpi_restock(),
				value: c.restock,
				href: attention(c.restock, 'restock'),
				tone: c.restock ? 'incomplete' : undefined
			},
			{
				key: 'kits',
				label: m.dash_kpi_kits(),
				value: c.kits_attention,
				href: c.kits_attention ? `${base}/items?kits=1` : undefined,
				tone: c.kits_attention ? 'due' : undefined
			},
			{
				key: 'shopping',
				label: m.dash_kpi_shopping(),
				value: c.shopping_open,
				href: `${base}/shopping`
			}
		];
		if (s?.usage)
			out.push({
				key: 'uses',
				label: m.dash_kpi_uses({ days: data.days }),
				value: s.usage.total,
				href: shown('usage_chart') ? '#w-usage_chart' : undefined,
				spark: s.usage.buckets.map((b) => b.count),
				sparkLabel: m.dash_kpi_uses_trend({ days: data.days })
			});
		return out;
	});

	const expirySum = $derived(s?.expiries?.weeks.reduce((n, b) => n + b.count, 0) ?? 0);
	const weekBars = (buckets: { start: string; count: number }[], unit: 'day' | 'week') =>
		buckets.map((b) => ({
			key: b.start,
			tick: fmtDayMonth(b.start),
			label: unit === 'day' ? fmtDate(b.start) : m.dash_week_of({ date: fmtDate(b.start) }),
			value: b.count
		}));
	const readiness = $derived.by(() => {
		const all = s?.readiness ?? [];
		const targeted = all
			.filter((g) => g.target && g.progress !== null)
			.sort((a, b) => Number(b.pinned) - Number(a.pinned));
		return { rows: targeted, untargeted: all.length - targeted.length, total: all.length };
	});
	const KIT_STATES = [
		{ key: 'ok', color: 'var(--chart-ok)' },
		{ key: 'due', color: 'var(--chart-due)' },
		{ key: 'incomplete', color: 'var(--chart-incomplete)' },
		{ key: 'expired', color: 'var(--chart-expired)' }
	] as const;

	let dialog: HTMLDialogElement | undefined = $state();
</script>

<svelte:head><title>{data.collection.name} · {m.app_name()}</title></svelte:head>

<main class="page wide dash">
	<div class="dash-head">
		<h1>{data.collection.name}</h1>
		<div class="row dash-tools">
			{#if data.canWrite}
				<a class="btn primary" href="{base}/items/new">{m.item_add()}</a>
				<a class="btn" href="{base}/locations/new">{m.location_add()}</a>
			{/if}
			<button
				type="button"
				class="btn"
				data-testid="dash-customize"
				onclick={() => dialog?.showModal()}
			>
				<Icon name="settings" size={16} />
				{m.dash_customize()}
			</button>
		</div>
	</div>
	{#if s?.usage}
		<div class="period" role="group" aria-label={m.dash_period()}>
			<span class="small muted" aria-hidden="true">{m.dash_period()}</span>
			{#each PERIODS as p (p.days)}
				<a
					href="?days={p.days}"
					class="seg"
					aria-current={data.days === p.days ? 'true' : undefined}
					data-sveltekit-noscroll
				>
					{p.label()}
				</a>
			{/each}
		</div>
	{/if}

	{#if empty}<p class="empty" data-testid="all-clear">{m.dash_all_clear()}</p>{/if}

	<div class="dash-wrap">
		<div class="dash-grid">
			{#each visible as w (w.id)}
				{#if w.id === 'kpis' && tiles.length}
					<section
						class="w full"
						id="w-kpis"
						aria-label={m.dash_kpis_label()}
						data-testid="dash-kpis"
					>
						<ul class="kpis">
							{#each tiles as t (t.key)}
								<li>
									<svelte:element
										this={t.href ? 'a' : 'div'}
										href={t.href}
										class="kpi"
										data-testid="kpi-{t.key}"
									>
										<span class="kpi-label">
											{#if t.tone}<span class="dot {t.tone}" aria-hidden="true"></span>{/if}
											{t.label}
										</span>
										<span class="kpi-row">
											<strong class="kpi-value">{fmtCompact(t.value)}</strong>
											{#if t.spark && t.sparkLabel}
												<Sparkline values={t.spark} label={t.sparkLabel} />
											{/if}
										</span>
									</svelte:element>
								</li>
							{/each}
						</ul>
					</section>
				{:else if w.id === 'attention' && (d.overdue.length || d.dueSoon.length || d.kits.length)}
					<div class="w full attention" id="w-attention">
						{#if d.overdue.length}
							<section id="sec-overdue" aria-labelledby="h-overdue" data-testid="dash-overdue">
								<h2 id="h-overdue">
									{m.dash_overdue()} <span class="badge overdue">{d.overdue.length}</span>
								</h2>
								<ul class="list">
									{#each d.overdue as r (r.point_id)}
										<li>
											<a class="rowlink" href="{base}/items/{r.item_id}/points/{r.point_id}">
												<span>{r.item_name} · {r.point_name}</span><span class="badge overdue">
													{fmtDate(r.next_due)}
												</span>
											</a>
										</li>
									{/each}
								</ul>
							</section>
						{/if}

						{#if d.dueSoon.length}
							<section id="sec-due-soon" aria-labelledby="h-soon" data-testid="dash-due-soon">
								<h2 id="h-soon">{m.dash_due_soon({ days: d.soonDays })}</h2>
								<ul class="list">
									{#each d.dueSoon as r (r.point_id)}
										<li>
											<a class="rowlink" href="{base}/items/{r.item_id}/points/{r.point_id}">
												<span>{r.item_name} · {r.point_name}</span>
												<span class="badge due">
													{r.state === 'due' ? m.due_today() : fmtDate(r.next_due)}
												</span>
											</a>
										</li>
									{/each}
								</ul>
							</section>
						{/if}

						{#if d.kits.length}
							<section id="sec-kits" aria-labelledby="h-kits" data-testid="dash-kits">
								<h2 id="h-kits">{m.dash_kits()}</h2>
								<ul class="list">
									{#each d.kits as k (k.id)}
										<li>
											<a class="rowlink" href="{base}/items/{k.id}">
												<span>{k.name}</span><span class="badge {kitStateClass(k.status)}">
													{kitStateText(k.status)}
												</span>
											</a>
										</li>
									{/each}
								</ul>
							</section>
						{/if}
					</div>
				{:else if w.id === 'readiness' && s?.readiness}
					<section class="w third card chart-card" id="w-readiness" aria-labelledby="h-readiness">
						<h2 id="h-readiness">{m.dash_w_readiness()}</h2>
						<p class="sub">{m.dash_readiness_sub()}</p>
						{#if readiness.rows.length}
							<HBars
								rows={readiness.rows.map((g) => ({
									key: g.id,
									label: g.name,
									value: g.progress ?? 0,
									display: fmtPercent(g.progress ?? 0),
									note:
										g.days_of_supply !== null
											? m.group_days_of_supply({
													days: fmtNumber(Math.floor(g.days_of_supply * 10) / 10)
												})
											: `${fmtNumber(g.total.amount)} / ${fmtNumber(g.target?.amount)} ${g.total.unit}`,
									href: `${base}/groups/${g.id}`
								}))}
								max={1}
								track
								caption={m.dash_readiness_caption()}
								labelHeader={m.dash_col_group()}
								valueHeader={m.dash_col_progress()}
							/>
							{#if readiness.untargeted}
								<p class="small muted">
									{m.dash_readiness_untargeted({ count: readiness.untargeted })}
								</p>
							{/if}
						{:else}
							<p class="empty">
								<a href="{base}/groups">{m.dash_readiness_empty()}</a>
							</p>
						{/if}
					</section>
				{:else if w.id === 'expiry_chart' && s?.expiries}
					<section class="w third card chart-card" id="w-expiry_chart" aria-labelledby="h-expiry">
						<h2 id="h-expiry">{m.dash_w_expiry_chart()}</h2>
						<p class="sub">
							{m.dash_expiry_sub({ days: s.horizon_days })}
							{#if s.expiries.expired}
								<span class="badge expired">
									{m.dash_expired_already({ count: fmtNumber(s.expiries.expired) })}
								</span>
							{/if}
						</p>
						{#if expirySum || s.expiries.expired}
							<BarChart
								data={weekBars(s.expiries.weeks, 'week')}
								caption={m.dash_expiry_caption({ count: expirySum, days: s.horizon_days })}
								labelHeader={m.dash_col_week()}
								valueHeader={m.dash_col_batches()}
							/>
						{:else}
							<p class="empty">{m.dash_expiry_none({ days: s.horizon_days })}</p>
						{/if}
					</section>
				{:else if w.id === 'kit_donut' && s?.kits}
					<section class="w third card chart-card" id="w-kit_donut" aria-labelledby="h-kitdonut">
						<h2 id="h-kitdonut">{m.dash_w_kit_donut()}</h2>
						<p class="sub">{m.dash_kits_sub()}</p>
						{#if s.kits.total}
							<Donut
								data={KIT_STATES.map((k) => ({
									key: k.key,
									label: kitStateText(k.key),
									value: s.kits?.[k.key] ?? 0,
									color: k.color
								}))}
								centerValue={fmtNumber(s.kits.total)}
								centerLabel={m.dash_kits_center({ count: s.kits.total })}
								caption={m.dash_kits_caption({ count: s.kits.total })}
								labelHeader={m.dash_col_status()}
								valueHeader={m.dash_col_kits()}
							/>
						{:else}
							<p class="empty">{m.dash_kits_none()}</p>
						{/if}
					</section>
				{:else if w.id === 'usage_chart' && s?.usage}
					<section class="w full card chart-card" id="w-usage_chart" aria-labelledby="h-usage">
						<h2 id="h-usage">{m.dash_w_usage_chart()}</h2>
						<p class="sub">
							{s.usage.unit === 'day' ? m.dash_usage_sub_day() : m.dash_usage_sub_week()}
						</p>
						{#if s.usage.total}
							<div class="usage">
								<BarChart
									data={weekBars(s.usage.buckets, s.usage.unit)}
									caption={m.dash_usage_caption({ count: s.usage.total, days: data.days })}
									labelHeader={s.usage.unit === 'day' ? m.dash_col_day() : m.dash_col_week()}
									valueHeader={m.dash_col_uses()}
									height={200}
								/>
								<div class="by">
									<h3>{m.dash_usage_by()}</h3>
									<HBars
										rows={Object.entries(s.usage.by_reason)
											.filter(([, n]) => n > 0)
											.sort((a, b) => b[1] - a[1])
											.map(([r, n]) => ({
												key: r,
												label: reasonText(r),
												value: n,
												display: fmtNumber(n)
											}))}
										labelHeader={m.dash_col_purpose()}
										valueHeader={m.dash_col_uses()}
									/>
								</div>
							</div>
						{:else}
							<p class="empty">{m.dash_usage_none({ days: data.days })}</p>
						{/if}
					</section>
				{:else if w.id === 'groups' && d.groups.length}
					<section
						class="w full"
						id="w-groups"
						aria-labelledby="h-groups"
						data-testid="dash-groups"
					>
						<h2 id="h-groups" class="visually-hidden">{m.groups_title()}</h2>
						<div class="tiles">
							{#each d.groups as g (g.id)}
								<GroupTile
									href="{base}/groups/{g.id}"
									name={g.name}
									total={g.total}
									target={g.target}
									progress={g.progress}
									days={g.days_of_supply}
								/>
							{/each}
						</div>
					</section>
				{:else if w.id === 'expiring' && d.expiring.length}
					<section
						class="w half"
						id="sec-expiring"
						aria-labelledby="h-exp"
						data-testid="dash-expiring"
					>
						<h2 id="h-exp">{m.dash_expiring({ days: d.soonDays })}</h2>
						<ul class="list">
							{#each d.expiring as b (b.batch_id)}
								<li>
									<a class="rowlink" href="{base}/items/{b.item_id}">
										<span>{b.item_name} · {fmtNumber(b.quantity)} {b.unit}</span>
										<span class="badge {b.expired ? 'expired' : 'due'}">
											{b.expired
												? m.batch_expired({ date: fmtDate(b.effective_expiry) })
												: fmtDate(b.effective_expiry)}
										</span>
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{:else if w.id === 'rotate' && d.rotateSoon.length}
					<section class="w half" id="sec-rotate" aria-labelledby="h-rot" data-testid="dash-rotate">
						<h2 id="h-rot">{m.dash_rotate_soon()}</h2>
						<ul class="list">
							{#each d.rotateSoon as b (b.batch_id)}
								<li>
									<a
										class="rowlink"
										href={b.consumable
											? `${base}/items/${b.item_id}/use?reason=rotation`
											: `${base}/items/${b.item_id}`}
									>
										<span>{b.item_name} · {fmtNumber(b.quantity)} {b.unit}</span><span
											class="badge"
										>
											{fmtDate(b.effective_expiry)}
										</span>
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{:else if w.id === 'restock' && d.restock.length}
					<section
						class="w half"
						id="sec-restock"
						aria-labelledby="h-restock"
						data-testid="dash-restock"
					>
						<h2 id="h-restock">{m.dash_restock()}</h2>
						<ul class="list">
							{#each d.restock as i (i.id)}
								<li>
									<a class="rowlink" href="{base}/items/{i.id}">
										<span>{i.name}</span>
										<span class="small muted">
											{i.reason === 'below_min'
												? m.restock_below_min({
														qty: fmtNumber(i.qty),
														min: fmtNumber(i.min_quantity),
														unit: i.unit
													})
												: (i.note ?? m.badge_restock())}
										</span>
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{:else if w.id === 'first_test' && d.needsFirstTest.length}
					<section
						class="w half"
						id="sec-first-test"
						aria-labelledby="h-first"
						data-testid="dash-first-test"
					>
						<h2 id="h-first">{m.badge_needs_first_test()}</h2>
						<ul class="list">
							{#each d.needsFirstTest as i (i.id)}<li>
									<a class="rowlink" href="{base}/items/{i.id}">{i.name}</a>
								</li>{/each}
						</ul>
					</section>
				{/if}
			{/each}
		</div>
	</div>

	<dialog bind:this={dialog} class="customize" aria-labelledby="h-customize">
		<form
			method="post"
			action="?/layout"
			data-testid="dash-layout"
			use:enhance={({ submitter }) =>
				async ({ update, result }) => {
					await update({ reset: false });
					if (result.type === 'success' && submitter?.getAttribute('name') !== 'move')
						dialog?.close();
				}}
		>
			<h2 id="h-customize">{m.dash_customize_title()}</h2>
			<p class="small muted">{m.dash_customize_intro()}</p>
			<ol class="wlist">
				{#each data.widgets as w, n (w.id)}
					{@const name = WIDGET_LABELS[w.id]()}
					<li class:dim={w.hidden}>
						<label class="check">
							<input type="checkbox" name="show" value={w.id} checked={!w.hidden} />
							{name}
						</label>
						<span class="moves">
							<button
								type="submit"
								name="move"
								value="{w.id}:up"
								class="mv"
								disabled={n === 0}
								aria-label={m.dash_move_up({ name })}
							>
								<Icon name="up" size={16} />
							</button>
							<button
								type="submit"
								name="move"
								value="{w.id}:down"
								class="mv"
								disabled={n === data.widgets.length - 1}
								aria-label={m.dash_move_down({ name })}
							>
								<Icon name="down" size={16} />
							</button>
						</span>
					</li>
				{/each}
			</ol>
			<div class="actions">
				<button class="primary" type="submit">{m.dash_layout_apply()}</button>
				<button type="button" onclick={() => dialog?.close()}>{m.dash_close()}</button>
			</div>
		</form>
	</dialog>
</main>

<style>
	.dash-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		margin-bottom: 0.75rem;
	}
	.dash-head h1 {
		margin: 0;
	}
	.dash-tools .btn {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}
	.period {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		flex-wrap: wrap;
		margin-bottom: 1rem;
	}
	.period > span {
		margin-right: 0.35rem;
	}
	.period .seg {
		padding: 0.3rem 0.7rem;
		border-radius: 99px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		text-decoration: none;
		font-size: 0.85rem;
		min-height: 32px;
		display: inline-flex;
		align-items: center;
	}
	.period .seg[aria-current='true'] {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
		font-weight: 600;
	}

	/* the grid adapts to the space the page has (the sidebar takes some), not the viewport */
	.dash-wrap {
		container-type: inline-size;
	}
	.dash-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1rem;
	}
	@container (min-width: 40rem) {
		.dash-grid {
			grid-template-columns: repeat(12, minmax(0, 1fr));
		}
		.w {
			grid-column: span 12;
		}
		.w.half,
		.w.third {
			grid-column: span 6;
		}
	}
	@container (min-width: 60rem) {
		.w.third {
			grid-column: span 4;
		}
	}
	.w > h2,
	.attention h2 {
		margin-top: 0;
	}
	.attention {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
		align-items: start;
	}
	.card.w + .card.w {
		margin-top: 0;
	}

	/* KPI tiles */
	.kpis {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 7.75rem), 1fr));
	}
	.kpis li {
		display: flex;
	}
	.kpi {
		flex: 1;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: 0.35rem;
		padding: 0.75rem 0.9rem;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		box-shadow: var(--shadow);
		color: inherit;
		text-decoration: none;
		min-height: 5.25rem;
	}
	a.kpi:hover {
		border-color: var(--accent);
	}
	.kpi-label {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.8rem;
		color: var(--muted);
		font-weight: 500;
		line-height: 1.25;
	}
	.kpi-row {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.kpi-value {
		font-size: 1.75rem;
		font-weight: 650;
		line-height: 1;
	}
	.dot {
		width: 0.55rem;
		height: 0.55rem;
		border-radius: 50%;
		flex: none;
	}
	.dot.overdue {
		background: var(--overdue);
	}
	.dot.due {
		background: var(--chart-due);
	}
	.dot.expired {
		background: var(--chart-expired);
	}
	.dot.incomplete {
		background: var(--chart-incomplete);
	}

	/* chart cards */
	.chart-card {
		display: flex;
		flex-direction: column;
		min-width: 0;
		padding: 1rem 1.1rem;
	}
	.chart-card h2 {
		font-size: 1rem;
		margin: 0;
	}
	.sub {
		margin: 0.15rem 0 0.9rem;
		font-size: 0.85rem;
		color: var(--muted);
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
	}
	.usage {
		display: grid;
		gap: 1.25rem;
	}
	@container (min-width: 50rem) {
		.usage {
			grid-template-columns: minmax(0, 2fr) minmax(14rem, 1fr);
			align-items: start;
		}
	}
	.by h3 {
		font-size: 0.85rem;
		color: var(--muted);
		font-weight: 600;
		margin: 0 0 0.6rem;
	}

	/* customize dialog */
	.customize {
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		padding: 1.1rem 1.25rem;
		width: min(28rem, calc(100vw - 2rem));
		box-shadow: 0 10px 40px rgb(0 0 0 / 0.25);
	}
	.customize::backdrop {
		background: rgb(0 0 0 / 0.4);
	}
	.customize h2 {
		margin-top: 0;
	}
	.wlist {
		list-style: none;
		margin: 0.5rem 0;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.wlist li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.25rem 0.5rem 0.25rem 0.75rem;
		border-top: 1px solid var(--border);
	}
	.wlist li:first-child {
		border-top: 0;
	}
	.wlist li.dim .check {
		color: var(--muted);
	}
	.wlist .check {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0;
		font-weight: 500;
		min-height: var(--control-h);
		flex: 1;
	}
	.moves {
		display: inline-flex;
		gap: 0.25rem;
	}
	.mv {
		min-width: 36px;
		min-height: 36px;
		padding: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}
</style>
