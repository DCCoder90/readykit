/**
 * Single place that reacts to any change of an item's stock, dates or placement.
 * Every write path that can affect derived state calls this, inside its transaction.
 * (Phase 4 adds the shopping-list sync.)
 */
import type { Access, Svc } from './context.ts';
import { recomputeDueForItem } from './inspections.ts';

export async function afterStockChange(svc: Svc, _access: Access, itemId: string): Promise<void> {
	await recomputeDueForItem(svc, itemId);
}
