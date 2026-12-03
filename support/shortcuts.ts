/**
 * Setup shortcuts through the storefront's own API, for tests where the bag is the starting point rather
 * than the thing under test. They use the page's cookies, so the browser sees the same bag.
 */
import type { Page } from '@playwright/test';
import { STOREFRONT_URL } from './env.ts';

export async function addToBag(page: Page, id: number, quantity = 1): Promise<void> {
  // The BFF refuses writes without a same-origin Origin header (src/server/bag-route.ts sameOrigin).
  const res = await page.request.post('/api/cart/items', {
    data: { id, quantity },
    headers: { Origin: STOREFRONT_URL },
  });
  if (!res.ok())
    throw new Error(`Adding ${id} x${quantity} failed: HTTP ${res.status()} ${await res.text()}`);
}
