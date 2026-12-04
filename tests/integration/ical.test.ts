/** iCal feed: events from points and batches, parsed back with a real iCal parser (ical.js). */
import ICAL from 'ical.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { calendarEvents, escapeText, foldLine, renderCalendar } from '#lib/server/notify/ical.ts';
import { createItem, deleteItem, updateItem } from '#lib/server/services/items.ts';
import { addBatch } from '#lib/server/services/batches.ts';
import { createPoint } from '#lib/server/services/inspections.ts';
import { authenticateToken, resetCalendarToken } from '#lib/server/services/tokens.ts';
import type { Access } from '#lib/server/services/context.ts';
import { createTestCtx, ownerWithCollection, type TestCtx } from '../helpers/svc.ts';

const APP = 'https://ready.example.test';

function parse(ics: string) {
	const comp = new ICAL.Component(ICAL.parse(ics) as unknown[]);
	return {
		name: comp.getFirstPropertyValue('x-wr-calname'),
		events: comp.getAllSubcomponents('vevent').map((v) => {
			const e = new ICAL.Event(v);
			return {
				uid: e.uid,
				start: e.startDate.toString(),
				end: e.endDate.toString(),
				allDay: e.startDate.isDate,
				summary: e.summary,
				description: e.description,
				url: v.getFirstPropertyValue('url')
			};
		})
	};
}

describe('iCal', () => {
	let ctx: TestCtx;
	let owner: Access;
	let cal: Access;
	beforeAll(async () => {
		ctx = await createTestCtx();
		({ access: owner } = await ownerWithCollection(ctx.svc));
		cal = await authenticateToken(ctx.svc, await resetCalendarToken(ctx.svc, owner), 'ical');
	});
	afterAll(async () => ctx.destroy());

	it('lists inspection points and batch expiries as all-day events that parse back', async () => {
		const gen = await createItem(ctx.svc, owner, { name: 'Generator, 7kW; "big"' });
		await createPoint(ctx.svc, owner, gen.id, {
			name: 'Run under load',
			checklist: '- start\n- 30 min, check oil',
			interval_value: '1',
			interval_unit: 'months'
		});
		const rice = await createItem(ctx.svc, owner, {
			name: 'Rice 🍚',
			tracking: 'batched',
			unit: 'kg'
		});
		await addBatch(ctx.svc, owner, rice.id, { quantity: '5', printed_expiry: '2030-02-28' });
		await addBatch(ctx.svc, owner, rice.id, { quantity: '1', estimated_expiry: '2029-12-31' });
		await addBatch(ctx.svc, owner, rice.id, { quantity: '2' }); // no date: no event
		await addBatch(ctx.svc, owner, rice.id, { quantity: '0', printed_expiry: '2028-01-01' }); // empty
		// trashed and retired items drop out
		const gone = await createItem(ctx.svc, owner, { name: 'Gone', tracking: 'batched' });
		await addBatch(ctx.svc, owner, gone.id, { quantity: '1', printed_expiry: '2027-01-01' });
		await deleteItem(ctx.svc, owner, gone.id);
		const old = await createItem(ctx.svc, owner, { name: 'Old radio' });
		await createPoint(ctx.svc, owner, old.id, {
			name: 'Batteries',
			interval_value: '1',
			interval_unit: 'years'
		});
		await updateItem(ctx.svc, owner, old.id, { name: 'Old radio', status: 'retired' });

		const ics = renderCalendar(
			'readykit · Home',
			await calendarEvents(ctx.svc, cal, APP),
			ctx.svc.now()
		);
		expect(ics.endsWith('\r\n')).toBe(true);
		expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
		const { name, events } = parse(ics);
		expect(name).toBe('readykit · Home');
		expect(events).toEqual([
			{
				uid: expect.stringMatching(/^point-.+@ready\.example\.test$/) as string,
				// never inspected: due on the item's created date (test clock 2026-06-15)
				start: '2026-06-15',
				end: '2026-06-16',
				allDay: true,
				summary: 'Inspect: Run under load — Generator, 7kW; "big"',
				description: '- start\n- 30 min, check oil',
				url: `${APP}/c/${owner.collectionId}/items/${gen.id}`
			},
			{
				uid: expect.stringMatching(/^batch-/) as string,
				start: '2029-12-31',
				end: '2030-01-01',
				allDay: true,
				summary: 'Expires: Rice 🍚 (1 kg)',
				description: null,
				url: `${APP}/c/${owner.collectionId}/items/${rice.id}`
			},
			{
				uid: expect.stringMatching(/^batch-/) as string,
				start: '2030-02-28',
				end: '2030-03-01',
				allDay: true,
				summary: 'Expires: Rice 🍚 (5 kg)',
				description: null,
				url: `${APP}/c/${owner.collectionId}/items/${rice.id}`
			}
		]);
	});

	it('needs a calendar token', async () => {
		await expect(calendarEvents(ctx.svc, owner, APP)).rejects.toMatchObject({ code: 'forbidden' });
	});

	it('escapes text and folds long lines on octet boundaries without splitting characters', () => {
		expect(escapeText('a,b;c\\d\ne\r\nf')).toBe('a\\,b\\;c\\\\d\\ne\\nf');
		const long = 'SUMMARY:' + 'é🍚x'.repeat(40);
		const folded = foldLine(long);
		const parts = folded.split('\r\n');
		expect(parts.length).toBeGreaterThan(1);
		for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
		expect(parts.slice(1).every((p) => p.startsWith(' '))).toBe(true);
		expect(parts.map((p, i) => (i ? p.slice(1) : p)).join('')).toBe(long);
		expect(foldLine('short')).toBe('short');
		const { events } = parse(
			renderCalendar(
				'x',
				[{ uid: 'u', date: '2030-01-01', summary: 'é🍚x'.repeat(40) }],
				new Date()
			)
		);
		expect(events[0].summary).toBe('é🍚x'.repeat(40));
	});
});
