/**
 * iCal feed (PLAN › iCal): a person's upcoming inspection points and batch expiries in one
 * collection, as all-day events. RFC 5545: CRLF line ends, escaped text, lines folded at 75 octets.
 */
import { m } from '#lib/paraglide/messages.js';
import { effectiveExpiry } from '../services/batches.ts';
import { assertCalendar, type Access, type Svc } from '../services/context.ts';
import { addDays } from '../services/time.ts';

export interface CalEvent {
	uid: string;
	/** YYYY-MM-DD */
	date: string;
	summary: string;
	description?: string;
	url?: string;
}

export function escapeText(s: string): string {
	return s
		.replace(/\\/g, '\\\\')
		.replace(/;/g, '\\;')
		.replace(/,/g, '\\,')
		.replace(/\r\n|\r|\n/g, '\\n');
}

/** Folds a content line to at most 75 octets per line (continuations start with one space). */
export function foldLine(line: string): string {
	const enc = new TextEncoder();
	if (enc.encode(line).length <= 75) return line;
	const out: string[] = [];
	let cur = '';
	let size = 0;
	for (const ch of line) {
		const n = enc.encode(ch).length;
		const limit = out.length === 0 ? 75 : 74; // continuation lines carry a leading space
		if (size + n > limit) {
			out.push(cur);
			cur = '';
			size = 0;
		}
		cur += ch;
		size += n;
	}
	out.push(cur);
	return out.join('\r\n ');
}

const stamp = (d: Date) =>
	d
		.toISOString()
		.replace(/[-:]/g, '')
		.replace(/\.\d{3}/, '');
const day = (iso: string) => iso.replace(/-/g, '');

export function renderCalendar(name: string, events: CalEvent[], now: Date): string {
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//readykit//readykit//EN',
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		`X-WR-CALNAME:${escapeText(name)}`
	];
	for (const e of events) {
		lines.push(
			'BEGIN:VEVENT',
			`UID:${e.uid}`,
			`DTSTAMP:${stamp(now)}`,
			`DTSTART;VALUE=DATE:${day(e.date)}`,
			`DTEND;VALUE=DATE:${day(addDays(e.date, 1))}`,
			`SUMMARY:${escapeText(e.summary)}`,
			'TRANSP:TRANSPARENT'
		);
		if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
		if (e.url) lines.push(`URL:${e.url}`);
		lines.push('END:VEVENT');
	}
	lines.push('END:VCALENDAR');
	return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** Events for the token's collection: every scheduled inspection point and dated batch. */
export async function calendarEvents(
	svc: Svc,
	access: Access,
	appUrl: string
): Promise<CalEvent[]> {
	assertCalendar(access);
	const c = access.collectionId;
	const link = (itemId: string) => `${appUrl}/c/${c}/items/${itemId}`;
	const points = await svc.db
		.selectFrom('inspection_points as p')
		.innerJoin('items as i', 'i.id', 'p.item_id')
		.select([
			'p.id',
			'p.name',
			'p.checklist',
			'p.next_due',
			'i.id as item_id',
			'i.name as item_name'
		])
		.where('p.collection_id', '=', c)
		.where('p.deleted_at', 'is', null)
		.where('i.deleted_at', 'is', null)
		.where('i.status', '!=', 'retired')
		.where('p.next_due', 'is not', null)
		.execute();
	const batches = await svc.db
		.selectFrom('batches as b')
		.innerJoin('items as i', 'i.id', 'b.item_id')
		.select([
			'b.id',
			'b.quantity',
			'b.printed_expiry',
			'b.estimated_expiry',
			'i.id as item_id',
			'i.name as item_name',
			'i.unit'
		])
		.where('b.collection_id', '=', c)
		.where('b.deleted_at', 'is', null)
		.where('b.quantity', '>', 0)
		.where('i.deleted_at', 'is', null)
		.where('i.status', '!=', 'retired')
		.execute();
	const host = new URL(appUrl).host;
	const events: CalEvent[] = [
		...points.map((p) => ({
			uid: `point-${p.id}@${host}`,
			date: p.next_due as string,
			summary: m.ical_inspect({ point: p.name, item: p.item_name }),
			description: p.checklist ?? undefined,
			url: link(p.item_id)
		})),
		...batches.flatMap((b) => {
			const date = effectiveExpiry(b);
			if (!date) return [];
			return [
				{
					uid: `batch-${b.id}@${host}`,
					date,
					summary: m.ical_expires({ item: b.item_name, quantity: `${b.quantity} ${b.unit}` }),
					url: link(b.item_id)
				}
			];
		})
	];
	return events.sort((a, b) => a.date.localeCompare(b.date) || a.uid.localeCompare(b.uid));
}
