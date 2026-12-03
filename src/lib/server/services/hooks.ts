/**
 * Single place that reacts to any change of an item's stock, dates or placement.
 * Every write path that can affect derived state calls this, inside its transaction.
 * (Phase 3 adds recomputeDue, phase 4 adds the shopping-list sync.)
 */
import type { Access, Svc } from './context.ts';

export async function afterStockChange(_svc: Svc, _access: Access, _itemId: string): Promise<void> {
	// derived state is added by later phases
}
