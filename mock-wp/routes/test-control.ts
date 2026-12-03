/**
 * Test-only routes under /__test. server.ts answers them only with the x-test-control header, and the
 * storefront never calls them (it only knows /wp-json).
 */
import { HOME_ADDRESS, OFFICE_ADDRESS } from '../fixtures/customers.ts';
import { bodyObject, int, ok, str, wpError, type Router } from '../http.ts';
import { allProductIds, sendStockChanged } from '../revalidate.ts';
import { customerFrom, exhaust, purchasable, reset, state, type OrderStatus } from '../state.ts';

const LIMITS: Record<string, number> = { coupon: 10, checkout: 10 };
const STATUSES: OrderStatus[] = [
  'pending',
  'processing',
  'on-hold',
  'completed',
  'cancelled',
  'failed',
  'refunded',
];

export function testControlRoutes(r: Router): void {
  r.get('/__test/health', () => ok({ ok: true }));

  /**
   * A customer of the test's own, so parallel tests never share a bag or an address book.
   * { firstName?, lastName?, verified? (default true), addresses?: 'none' | 'home' | 'home+office' (default) }
   * Answers { id, email, password, firstName, lastName }.
   */
  r.post('/__test/customer', (ctx) => {
    const b = bodyObject(ctx);
    const id = state.nextCustomerId++;
    const firstName = str(b.firstName) || 'Asha';
    const lastName = str(b.lastName) || 'Rao';
    const name = `${firstName} ${lastName}`;
    const addresses =
      b.addresses === 'none'
        ? []
        : b.addresses === 'home'
          ? [{ ...HOME_ADDRESS, name }]
          : [
              { ...HOME_ADDRESS, name },
              { ...OFFICE_ADDRESS, name },
            ];
    const customer = customerFrom(id, {
      email: `shopper-${id}@example.test`,
      password: `Test-Password-${id}`,
      firstName,
      lastName,
      mobile: HOME_ADDRESS.mobile,
      verified: b.verified !== false,
      addresses,
    });
    state.customers.set(id, customer);
    return ok({ id, email: customer.email, password: customer.password, firstName, lastName });
  });

  /**
   * Everything back to the fixtures, then the storefront's catalogue caches are expired. Wipes every cart
   * and order, so only global setup and the serial project call it.
   */
  r.post('/__test/reset', async () => {
    reset();
    await sendStockChanged(allProductIds());
    return ok({ reset: true });
  });

  /** { variationId, stock, backorder? }. stock null means "not managed". Answers once the storefront knows. */
  r.post('/__test/stock', async (ctx) => {
    const b = bodyObject(ctx);
    const id = int(b.variationId);
    const item = id === null ? null : purchasable(id);
    if (id === null || !item) {
      return wpError('mock_unknown_item', `Unknown variation ${String(b.variationId)}`, 400);
    }
    const stock = b.stock === null ? null : int(b.stock);
    state.stock.set(id, { stock, backorders: b.backorder === true });
    await sendStockChanged([item.product.id]);
    return ok({ variationId: id, stock, backorders: b.backorder === true });
  });

  /** { variationId, price }: price in paise, as the Store API reports it. Answers once the storefront knows. */
  r.post('/__test/price', async (ctx) => {
    const b = bodyObject(ctx);
    const id = int(b.variationId);
    const price = int(b.price);
    const item = id === null ? null : purchasable(id);
    if (id === null || !item || price === null || price < 0) {
      return wpError('mock_bad_request', 'Send { variationId, price } with price in paise.', 400);
    }
    state.prices.set(id, price);
    await sendStockChanged([item.product.id]);
    return ok({ variationId: id, price });
  });

  /** { ip, action }: puts that IP's counter for `action` (coupon, checkout) at its limit. */
  r.post('/__test/rate-limit', (ctx) => {
    const b = bodyObject(ctx);
    const action = str(b.action);
    const max = LIMITS[action];
    if (!max || !str(b.ip))
      return wpError('mock_bad_request', `Send { ip, action: ${Object.keys(LIMITS).join(' | ')} }`, 400);
    exhaust(`${action}|ip|${str(b.ip)}`, max);
    return ok({ ip: b.ip, action, count: max });
  });

  r.post('/__test/order-status', (ctx) => {
    const b = bodyObject(ctx);
    const order = state.orders.get(int(b.orderId) ?? -1);
    const status = str(b.status) as OrderStatus;
    if (!order || !STATUSES.includes(status))
      return wpError('mock_bad_request', 'Unknown order or status.', 400);
    order.status = status;
    return ok({ orderId: order.id, status });
  });

  /** { route, status }: the next request whose path ends with `route` fails with `status`. */
  r.post('/__test/fail-next', (ctx) => {
    const b = bodyObject(ctx);
    const status = int(b.status);
    if (!str(b.route) || status === null || status < 400) {
      return wpError('mock_bad_request', 'Send { route, status } with status 400 or more.', 400);
    }
    state.failNext.push({ route: str(b.route).toLowerCase(), status });
    return ok({ queued: state.failNext.length });
  });

  r.get('/__test/calls', (ctx) => {
    const path = ctx.query.get('path')?.toLowerCase();
    const ip = ctx.query.get('ip');
    return ok(
      state.calls.filter((c) => (!path || c.path.toLowerCase().includes(path)) && (!ip || c.clientIp === ip)),
    );
  });

  r.get('/__test/orders', () => ok([...state.orders.values()]));

  // Captured emails arrive with the account tests (Phase 4).
  r.get('/__test/emails', () => ok([]));
}
