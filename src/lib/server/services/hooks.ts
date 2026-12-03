/**
 * Single place that reacts to any change of an item's stock, dates, flags or placement.
 * Every write path that can affect derived state calls this, inside its transaction.
 */
import type { Access, Svc } from './context.ts';
import { recomputeDueForItem } from './inspections.ts';
import { syncAutoShopping } from './shopping.ts';

export async function afterStockChange(svc: Svc, access: Access, itemId: string): Promise<void> {
	await recomputeDueForItem(svc, itemId);
	await syncAutoShopping(svc, access, itemId);
}
