/**
 * Optional Open Food Facts lookup for unknown barcodes (PLAN › Barcodes). Off unless the instance
 * admin turns it on, because it sends the scanned code to an external service. Only the code is
 * sent; the User-Agent names readykit and its version, nothing about the instance (D-77).
 */
import pkg from '../../../../package.json';
import { findUnit } from './units.ts';

export interface ProductHint {
	code: string;
	name: string | null;
	brand: string | null;
	/** as printed, e.g. "500 g" */
	quantity: string | null;
	size_amount: number | null;
	size_unit: string | null;
}

/** EAN-8/13, UPC-A/E and GTIN-14: Open Food Facts only knows numeric product codes. */
export const isProductCode = (code: string) => /^\d{8,14}$/.test(code);

interface OffResponse {
	status?: number;
	product?: {
		product_name?: string;
		brands?: string;
		quantity?: string;
		product_quantity?: string | number;
		product_quantity_unit?: string;
	};
}

/**
 * "500 g", "1.5 L", "12 x 330 ml" → the first amount with a known unit (for a multipack that is
 * the size of one, which is what the item's "size of one" means).
 */
export function parseQuantity(q: string | null | undefined): {
	amount: number | null;
	unit: string | null;
} {
	for (const m of (q ?? '').matchAll(/(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)\b/g)) {
		const unit = findUnit(m[2])?.code;
		if (unit) return { amount: Number(m[1].replace(',', '.')), unit };
	}
	return { amount: null, unit: null };
}

/**
 * Looks the code up. Returns null when the code is not a product code, the product is unknown,
 * or the service cannot be reached (the person just fills the form in by hand).
 */
export async function lookupProduct(
	code: string,
	baseUrl: string,
	fetchFn: typeof fetch = fetch
): Promise<ProductHint | null> {
	if (!isProductCode(code)) return null;
	const url = new URL(`/api/v2/product/${code}.json`, baseUrl);
	url.searchParams.set('fields', 'product_name,brands,quantity');
	let body: OffResponse;
	try {
		const res = await fetchFn(url, {
			headers: { 'user-agent': `readykit/${pkg.version}`, accept: 'application/json' },
			signal: AbortSignal.timeout(5000)
		});
		if (!res.ok) return null;
		body = (await res.json()) as OffResponse;
	} catch {
		return null;
	}
	const p = body.product;
	if (body.status !== 1 || !p) return null;
	const name = p.product_name?.trim() || null;
	const brand = p.brands?.split(',')[0]?.trim() || null;
	const quantity = p.quantity?.trim() || null;
	if (!name && !brand) return null;
	const { amount, unit } = parseQuantity(quantity);
	return { code, name, brand, quantity, size_amount: amount, size_unit: unit };
}
