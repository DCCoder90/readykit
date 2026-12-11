<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { fmtDate, fmtDateTime } from '#lib/format.ts';
	import { resultText } from '#lib/labels.ts';
	import { toText } from '#lib/text.ts';

	interface Entry {
		id: string;
		action: string;
		entity_type: string;
		at: string;
		user_name: string | null;
		before: Record<string, unknown> | null;
		after: Record<string, unknown> | null;
	}
	let {
		entries,
		timezone,
		showEntity = false,
		base
	}: {
		entries: Entry[];
		timezone: string;
		showEntity?: boolean;
		/** collection path (`/c/{id}`): when given, inspect entries link to their inspection */
		base?: string;
	} = $props();

	const IGNORED = new Set(['updated_at', 'created_at']);
	function changes(e: Entry): [string, unknown, unknown][] {
		if (!e.before || !e.after) return [];
		const keys = new Set([...Object.keys(e.before), ...Object.keys(e.after)]);
		return [...keys]
			.filter(
				(k) => !IGNORED.has(k) && JSON.stringify(e.before?.[k]) !== JSON.stringify(e.after?.[k])
			)
			.map((k) => [k, e.before?.[k], e.after?.[k]]);
	}
	const show = (v: unknown) => toText(v) || '—';
	const actionLabel = (a: string) =>
		({
			create: m.history_create(),
			update: m.history_update(),
			delete: m.history_delete(),
			restore: m.history_restore(),
			use: m.history_use(),
			inspect: m.history_inspect(),
			move: m.history_move(),
			purge: m.history_purge()
		})[a] ?? a;
	const inspectSummary = (e: Entry) => {
		const a = e.after ?? {};
		const parts = [
			toText(a.point),
			a.result ? resultText(toText(a.result)) : '',
			a.performed_on ? fmtDate(toText(a.performed_on)) : ''
		];
		if (a.quantity_counted !== null && a.quantity_counted !== undefined)
			parts.push(m.inspection_counted_short({ count: toText(a.quantity_counted) }));
		if (a.next_due) parts.push(m.inspection_next_due({ date: fmtDate(toText(a.next_due)) }));
		return parts.filter(Boolean).join(' · ');
	};
	const inspectionHref = (e: Entry) =>
		base && typeof e.after?.inspection_id === 'string'
			? `${base}/inspections/${e.after.inspection_id}`
			: null;
	const title = (e: Entry) =>
		toText(e.after?.name ?? e.before?.name ?? e.after?.filename ?? e.before?.filename);
</script>

{#if entries.length}
	<ol class="list history">
		{#each entries as e (e.id)}
			<li>
				<div class="row spread">
					<strong>
						{actionLabel(e.action)}{#if showEntity}<!-- i18n-ignore --> · {e.entity_type}{#if title(e)}
								· {title(e)}{/if}{/if}
					</strong>
					<span class="small muted">{fmtDateTime(e.at, timezone)}</span>
				</div>
				{#if e.action === 'inspect'}<div class="small" data-testid="inspect-summary">
						{#if inspectionHref(e)}<a href={inspectionHref(e)}>
								{inspectSummary(e)}
							</a>{:else}{inspectSummary(e)}{/if}
					</div>{/if}
				{#if e.user_name}<div class="small muted">{m.history_by({ name: e.user_name })}</div>{/if}
				{#if changes(e).length}
					<details>
						<summary class="small">{m.history_changes({ count: changes(e).length })}</summary>
						<table class="small">
							<thead>
								<tr>
									<th>{m.history_field()}</th><th>{m.history_before()}</th><th>
										{m.history_after()}
									</th>
								</tr>
							</thead>
							<tbody>
								{#each changes(e) as [k, b, a] (k)}
									<tr><td><code>{k}</code></td><td>{show(b)}</td><td>{show(a)}</td></tr>
								{/each}
							</tbody>
						</table>
					</details>
				{/if}
			</li>
		{/each}
	</ol>
{:else}
	<p class="empty">{m.history_empty()}</p>
{/if}
