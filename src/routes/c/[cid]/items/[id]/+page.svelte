<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate, fmtDatePrecision, fmtDateTime, fmtMoney, fmtNumber } from '#lib/format.ts';
	import FormError from '#lib/components/FormError.svelte';
	import Attachments from '#lib/components/Attachments.svelte';
	import HistoryList from '#lib/components/HistoryList.svelte';
	import BatchFields from '#lib/components/BatchFields.svelte';
	import DueBadge from '#lib/components/DueBadge.svelte';
	import PointFields from '#lib/components/PointFields.svelte';
	import { intervalText, kitStateClass, kitStateText, reasonText } from '#lib/labels.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const base = $derived(`/c/${data.collection.id}`);
	const item = $derived(data.item);
	const statusLabel = (s: string) =>
		s === 'on_order'
			? m.status_on_order()
			: s === 'retired'
				? m.status_retired()
				: m.status_active();
</script>

<svelte:head><title>{item.name} · {data.collection.name}</title></svelte:head>

<main class="page">
	<nav class="breadcrumb" aria-label={m.breadcrumb()}>
		{#each data.locationPath as p (p.id)}
			<a href="{base}/locations/{p.id}">{p.name}</a><!-- i18n-ignore --> ›
		{/each}
		{#if data.parent}<a href="{base}/items/{data.parent.id}">{data.parent.name}</a>{/if}
	</nav>
	{#if data.scanned}<p class="notice" role="status">{m.scan_found({ code: data.scanned })}</p>{/if}
	<div class="row spread">
		<h1>{item.name}</h1>
		{#if data.canWrite}<a class="btn" href="{base}/items/{item.id}/edit">{m.action_edit()}</a>{/if}
	</div>
	<div class="row">
		{#if item.is_kit}<span class="badge">{m.item_kit_badge()}</span>{/if}
		{#if item.consumable}<span class="badge" data-testid="consumable-badge">
				{m.item_consumable_badge()}
			</span>{/if}
		{#if data.kit}<span class="badge {kitStateClass(data.kit.status)}" data-testid="kit-status">
				{kitStateText(data.kit.status)}
			</span>{/if}
		{#if data.points.length && data.points[0].next_due}<DueBadge
				nextDue={data.points[0].next_due}
				today={data.today}
				soonDays={data.collection.digest_days}
			/>{/if}
		{#if item.status !== 'active'}<span class="badge">{statusLabel(item.status)}</span>{/if}
		{#if item.restock_flag}<span class="badge due">{m.badge_restock()}</span>{/if}
		{#if item.needs_first_test}<span class="badge due">{m.badge_needs_first_test()}</span>{/if}
		{#if data.category}<span class="badge">{data.category.name}</span>{/if}
		{#each data.tags as t (t.id)}<a
				class="badge tag"
				href="{base}/items?tag={t.id}"
				data-testid="item-tag"
				style:background={t.color ?? undefined}
			>
				{t.name}
			</a>{/each}
	</div>
	<FormError error={form?.error} issues={form?.issues} />
	{#if data.used}<p class="ok" role="status">{m.use_saved()}</p>{/if}
	{#if data.canWrite}
		<div class="actions">
			{#if item.consumable && data.qty > 0}
				<a class="btn primary" href="{base}/items/{item.id}/use">{m.use_action()}</a>
			{/if}
			<a class="btn" href="{base}/items/{item.id}/inspect">{m.inspect_item_action()}</a>
		</div>
	{/if}

	<div class="card stack">
		<div class="row spread">
			<span class="muted">{m.field_quantity()}</span>
			<strong data-testid="item-qty">{fmtNumber(data.qty, 3)} {item.unit}</strong>
		</div>
		{#if data.size}
			<div class="row spread">
				<span class="muted">{m.field_size()}</span>
				<span>{fmtNumber(data.size.amount)} {data.size.unit}</span>
			</div>
		{/if}
		{#if data.total}
			<div class="row spread">
				<span class="muted">{m.item_total_amount()}</span>
				<strong data-testid="item-total">
					{fmtNumber(data.total.amount)}
					{data.total.unit}
				</strong>
			</div>
		{/if}
		{#if item.min_quantity !== null}
			<div class="row spread">
				<span class="muted">{m.field_min_quantity()}</span><span>
					{fmtNumber(item.min_quantity)}
				</span>
			</div>
		{/if}
		{#if item.purpose}<p><strong>{m.field_purpose()}</strong>: {item.purpose}</p>{/if}
		{#if item.restock_flag && item.restock_reason}<p class="small">
				{m.field_restock_reason()}: {item.restock_reason}
			</p>{/if}
		{#if item.notes}<p class="notes">{item.notes}</p>{/if}
	</div>

	{#if item.tracking === 'batched'}
		<h2>{m.batches_title()}</h2>
		{#if data.batches.length}
			<ul class="list" data-testid="batches">
				{#each data.batches as b (b.id)}
					<li>
						<div class="row spread">
							<strong>{fmtNumber(b.quantity, 3)} {item.unit}</strong>
							<span>
								{#if b.effective_expiry}{m.batch_expires({
										date: fmtDate(b.effective_expiry)
									})}{#if !b.printed_expiry}
										<span class="badge">
											{m.batch_estimated()}
										</span>{/if}{:else}<span class="muted">{m.batch_no_expiry()}</span>{/if}
							</span>
						</div>
						<div class="small muted">
							{#if b.acquired_on}{m.batch_acquired({
									date: fmtDatePrecision(b.acquired_on, b.acquired_precision)
								})}{/if}
							{#if b.opened_on}
								· {m.batch_opened({ date: fmtDate(b.opened_on) })}{/if}
							{#if b.price !== null}
								· {fmtMoney(b.price, b.currency)}{/if}
							{#if b.vendor}
								· {b.vendor}{/if}
						</div>
						{#if b.notes}<div class="small">{b.notes}</div>{/if}
						{#if data.canWrite}
							<details>
								<summary class="small">{m.batch_edit()}</summary>
								<form method="post" action="?/updateBatch" use:enhance class="stack">
									<input type="hidden" name="batch_id" value={b.id} />
									<BatchFields values={b} idPrefix="b-{b.id}" />
									<div class="actions">
										<button class="primary" type="submit">{m.action_save()}</button>
									</div>
								</form>
								<form method="post" action="?/deleteBatch" use:enhance>
									<input type="hidden" name="batch_id" value={b.id} />
									<button class="danger" type="submit">{m.batch_delete()}</button>
								</form>
								<Attachments
									collectionId={data.collection.id}
									ownerType="batch"
									ownerId={b.id}
									attachments={data.batchAttachments[b.id] ?? []}
									canWrite={data.canWrite}
								/>
							</details>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">{m.batches_empty()}</p>
		{/if}
		{#if data.canWrite}
			<details class="card">
				<summary>{m.batch_add()}</summary>
				<form method="post" action="?/addBatch" use:enhance class="stack">
					<BatchFields idPrefix="new-batch" />
					<button class="primary" type="submit">{m.batch_add()}</button>
				</form>
			</details>
		{/if}
	{/if}

	{#if data.kit}
		<section aria-labelledby="h-kit" class="card stack">
			<h2 id="h-kit">{m.kit_status_title()}</h2>
			{#if data.kit.template}
				<p class="small muted">{m.kit_template_used({ name: data.kit.template.name })}</p>
				<ul class="list" data-testid="kit-lines">
					{#each data.kit.lines as l (l.line_id)}
						<li class="row spread">
							<span><span aria-hidden="true">{l.met ? '✓' : '✗'}</span> {l.label}</span>
							<span class="badge {l.met ? 'ok' : 'incomplete'}">
								{m.kit_line_count({
									have: fmtNumber(l.have),
									required: fmtNumber(l.required)
								})}<span class="visually-hidden">
									{l.met ? m.kit_line_met() : m.kit_line_unmet()}
								</span>
							</span>
						</li>
					{/each}
				</ul>
			{/if}
			{#if data.kit.short.length}
				<h3>{m.kit_short_title({ count: data.kit.short.length })}</h3>
				<ul class="list" data-testid="kit-short">
					{#each data.kit.short as s (s.item_id)}
						<li>
							<a class="rowlink" href="{base}/items/{s.item_id}">
								<span>{s.name}</span><span class="badge incomplete">
									{m.kit_short_count({ have: fmtNumber(s.have), min: fmtNumber(s.min) })}
								</span>
							</a>
						</li>
					{/each}
				</ul>
			{:else if data.kit.checked}
				<p class="small" data-testid="kit-at-min">
					<span aria-hidden="true">✓</span>
					{m.kit_all_at_min({ count: data.kit.checked })}
				</p>
			{/if}
			{#if data.kit.unchecked}
				<p class="small muted" data-testid="kit-no-min">
					{m.kit_no_min({ count: data.kit.unchecked })}
				</p>
			{/if}
			{#if data.kit.expired.length}
				<h3>{m.kit_expired_contents()}</h3>
				<ul class="list">
					{#each data.kit.expired as b (b.batch_id)}
						<li>
							<a class="rowlink" href="{base}/items/{b.item_id}">
								<span>{b.item_name} · {fmtNumber(b.quantity)}</span><span class="badge expired">
									{fmtDate(b.effective_expiry)}
								</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
			{#if data.kit.due.length}
				<h3>{m.kit_due_contents()}</h3>
				<ul class="list">
					{#each data.kit.due as d (d.point_id)}
						<li>
							<a class="rowlink" href="{base}/items/{d.item_id}/points/{d.point_id}">
								<span>{d.item_name} · {d.point_name}</span><span class="badge due">
									{fmtDate(d.next_due)}
								</span>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
			{#if form && 'minimumsSet' in form}
				<p class="ok small" role="status" data-testid="minimums-done">
					{m.kit_set_minimums_done({ count: Number(form.minimumsSet) })}
				</p>
			{/if}
			{#if data.canWrite && data.contents.length}
				<details open={data.kit.unchecked > 0}>
					<summary>{m.kit_set_minimums()}</summary>
					<form method="post" action="?/setMinimums" use:enhance class="stack">
						<p class="small muted">{m.kit_set_minimums_hint()}</p>
						{#if data.kit.checked}
							<label class="check">
								<input type="checkbox" name="replace" />{m.kit_set_minimums_replace()}
							</label>
						{/if}
						<button class="primary" type="submit">{m.kit_set_minimums()}</button>
					</form>
				</details>
				<details>
					<summary>{m.kit_save_template()}</summary>
					<form method="post" action="?/saveTemplate" use:enhance class="stack">
						<p class="small muted">{m.kit_save_template_hint()}</p>
						<div class="field">
							<label for="template-name">{m.kit_template_name()}</label>
							<input id="template-name" name="name" required defaultValue={item.name} />
						</div>
						<button type="submit">{m.kit_save_template()}</button>
					</form>
				</details>
			{/if}
		</section>
	{/if}

	<h2>{m.points_title()}</h2>
	{#if data.points.length}
		<ul class="list" data-testid="points">
			{#each data.points as p (p.id)}
				<li>
					<div class="row spread">
						<a href="{base}/items/{item.id}/points/{p.id}"><strong>{p.name}</strong></a>
						<DueBadge
							nextDue={p.next_due}
							today={data.today}
							soonDays={data.collection.digest_days}
						/>
					</div>
					<div class="row spread">
						<span class="small muted">
							{intervalText(p.interval_value, p.interval_unit)}{#if p.last_done_on}
								· {m.point_last_done({ date: fmtDate(p.last_done_on) })}{/if}
						</span>
						{#if data.canWrite}<a class="btn" href="{base}/items/{item.id}/points/{p.id}/inspect">
								{m.inspect_action()}
							</a>{/if}
					</div>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">{m.points_empty()}</p>
	{/if}
	{#if data.canWrite}
		<details class="card">
			<summary>{m.point_add()}</summary>
			<form method="post" action="?/addPoint" use:enhance class="stack">
				<PointFields idPrefix="new-point" />
				<button class="primary" type="submit">{m.point_add()}</button>
			</form>
		</details>
	{/if}

	{#if item.is_kit}
		<h2>{m.kit_contents()}</h2>
		{#if data.contents.length}
			<ul class="list">
				{#each data.contents as c (c.id)}
					<li>
						<a class="rowlink" href="{base}/items/{c.id}">
							<span>{c.name}</span><span class="num">{fmtNumber(c.qty)} {c.unit}</span>
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="empty">{m.kit_empty()}</p>
		{/if}
		{#if data.canWrite}<p>
				<a class="btn" href="{base}/items/new?kit={item.id}">{m.kit_add_content()}</a>
			</p>{/if}
	{/if}

	<h2>{m.barcodes_title()}</h2>
	{#if data.barcodes.length}
		<ul class="list" data-testid="barcodes">
			{#each data.barcodes as b (b.id)}
				<li class="row spread">
					<code>{b.code}</code>
					{#if data.canWrite}
						<form method="post" action="?/removeBarcode" use:enhance>
							<input type="hidden" name="barcode_id" value={b.id} />
							<button
								type="submit"
								class="danger"
								aria-label={m.barcode_remove_label({ code: b.code })}
							>
								{m.action_remove()}
							</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">{m.barcodes_none()}</p>
	{/if}
	{#if data.canWrite}
		<form method="post" action="?/addBarcode" use:enhance class="row">
			<label class="visually-hidden" for="barcode-code">{m.barcode_code()}</label>
			<input id="barcode-code" name="code" placeholder={m.barcode_code()} required />
			<button type="submit">{m.barcode_add()}</button>
		</form>
	{/if}

	<Attachments
		collectionId={data.collection.id}
		ownerType="item"
		ownerId={item.id}
		attachments={data.attachments}
		canWrite={data.canWrite}
	/>

	{#if data.usage.length}
		<h2>{m.usage_title()}</h2>
		<ul class="list" data-testid="usage">
			{#each data.usage as u (u.id)}
				<li class="row spread">
					<span>
						{fmtNumber(u.quantity, 3)}
						{item.unit} · {reasonText(u.reason)}{#if u.note}
							· {u.note}{/if}
					</span>
					<span class="small muted">{fmtDateTime(u.at, data.collection.timezone)}</span>
				</li>
			{/each}
		</ul>
	{/if}

	<h2>{m.history_title()}</h2>
	<HistoryList
		entries={data.history}
		timezone={data.collection.timezone}
		base="/c/{data.collection.id}"
	/>

	{#if data.canWrite}
		<form method="post" action="?/delete" use:enhance class="actions">
			<button class="danger" type="submit">{m.item_delete()}</button>
		</form>
	{/if}
</main>

<style>
	a.tag {
		color: inherit;
		text-decoration: none;
	}
	a.tag:hover {
		text-decoration: underline;
	}
	.notes {
		white-space: pre-wrap;
	}
</style>
