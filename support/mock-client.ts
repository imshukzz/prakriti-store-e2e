/**
 * The tests' handle on the fake WordPress (/__test routes). One client per test, tied to the test's own
 * client IP, so `calls()` returns only what this test caused.
 */
import type { Call, Order, OrderStatus } from '../mock-wp/state.ts';
import { MOCK_DIRECT_URL, TEST_CONTROL_HEADER } from './env.ts';

export class MockClient {
  constructor(readonly clientIp: string) {}

  private async send<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${MOCK_DIRECT_URL}/__test${path}`, {
      method,
      headers: { [TEST_CONTROL_HEADER]: '1', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`mock ${method} /__test${path}: HTTP ${res.status} ${await res.text()}`);
    return (await res.json()) as T;
  }

  reset() {
    return this.send('POST', '/reset');
  }

  /** `stock: null` means WooCommerce does not manage stock for it. */
  setStock(variationId: number, stock: number | null, backorder = false) {
    return this.send('POST', '/stock', { variationId, stock, backorder });
  }

  /** Price in paise, as the Store API reports it. */
  setPrice(variationId: number, price: number) {
    return this.send('POST', '/price', { variationId, price });
  }

  /** Puts this test's client IP at the limit for `action`. */
  exhaustRateLimit(action: 'coupon' | 'checkout') {
    return this.send('POST', '/rate-limit', { ip: this.clientIp, action });
  }

  setOrderStatus(orderId: number, status: OrderStatus) {
    return this.send('POST', '/order-status', { orderId, status });
  }

  /** The next request whose path ends with `route` fails with `status`. */
  failNext(route: string, status: number) {
    return this.send('POST', '/fail-next', { route, status });
  }

  /** Calls the storefront made to WordPress for this test, optionally only those whose path contains `path`. */
  calls(path?: string): Promise<Call[]> {
    const q = new URLSearchParams({ ip: this.clientIp, ...(path ? { path } : {}) });
    return this.send('GET', `/calls?${q}`);
  }

  orders(): Promise<Order[]> {
    return this.send('GET', '/orders');
  }

  /** A customer of this test's own (verified, with Home and Office addresses unless told otherwise). */
  createCustomer(options: CustomerOptions = {}): Promise<TestCustomer> {
    return this.send('POST', '/customer', options);
  }
}

export type CustomerOptions = {
  firstName?: string;
  lastName?: string;
  verified?: boolean;
  addresses?: 'none' | 'home' | 'home+office';
};

export type TestCustomer = {
  id: number;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
};
