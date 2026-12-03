/**
 * Setup shortcuts through the storefront's own API, for tests where the bag is the starting point rather
 * than the thing under test. They use the page's cookies, so the browser sees the same bag.
 */
import type { APIResponse, Page } from '@playwright/test';
import { STOREFRONT_URL } from './env.ts';

/** A same-origin POST to the BFF: it refuses writes without one (src/server/bag-route.ts sameOrigin). */
export function bffPost(page: Page, path: string, data: unknown): Promise<APIResponse> {
  return page.request.post(path, { data, headers: { Origin: STOREFRONT_URL } });
}

export async function addToBag(page: Page, id: number, quantity = 1): Promise<void> {
  const res = await bffPost(page, '/api/cart/items', { id, quantity });
  if (!res.ok())
    throw new Error(`Adding ${id} x${quantity} failed: HTTP ${res.status()} ${await res.text()}`);
}

/**
 * Signs in through the storefront's API (the sign-in page itself is tested in the account tests). Sets the
 * session cookies on the page's context and copies any guest bag into the account's bag, as the page does.
 */
export async function signIn(page: Page, email: string, password: string): Promise<void> {
  const res = await bffPost(page, '/api/account/sign-in', { email, password, next: '/account' });
  if (!res.ok()) throw new Error(`Signing in ${email} failed: HTTP ${res.status()} ${await res.text()}`);
}
