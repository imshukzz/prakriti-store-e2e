/**
 * Tells the storefront that products changed, the way prakriti-headless's stock notifier does
 * (includes/revalidate.php → storefront src/app/api/revalidate/route.ts): a "stock.changed" message, signed
 * with X-Prakriti-Timestamp and X-Prakriti-Signature = hex HMAC-SHA256 of "<timestamp>.<body>".
 *
 * The storefront caches catalogue reads ('use cache'), so without this a page would keep showing the old
 * stock or price after a test changes it.
 */
import { createHmac } from 'node:crypto';
import { REVALIDATE_SECRET, STOREFRONT_URL } from '../support/env.ts';
import { PRODUCTS } from './fixtures/catalogue.ts';

export async function sendStockChanged(productIds: number[]): Promise<void> {
  const products = PRODUCTS.filter((p) => productIds.includes(p.id)).map((p) => ({
    id: p.id,
    slug: p.slug,
    categories: [p.category],
  }));
  if (!products.length) return;

  const body = JSON.stringify({ event: 'stock.changed', products });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', REVALIDATE_SECRET).update(`${timestamp}.${body}`).digest('hex');
  try {
    const res = await fetch(`${STOREFRONT_URL}/api/revalidate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Prakriti-Timestamp': timestamp,
        'X-Prakriti-Signature': signature,
      },
      body,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${await res.text()}`);
  } catch (error) {
    // The mock can run without a storefront (npm run check:contracts); say so, do not fail.
    console.warn(`[mock-wp] revalidate failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export const allProductIds = () => PRODUCTS.map((p) => p.id);
