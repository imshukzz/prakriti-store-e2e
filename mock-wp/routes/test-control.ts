/**
 * Test-only routes under /__test. server.ts answers them only with the x-test-control header, and the
 * storefront never calls them (it only knows /wp-json).
 */
import { randomBytes } from 'node:crypto';
import { HOME_ADDRESS, OFFICE_ADDRESS } from '../fixtures/customers.ts';
import { bodyObject, int, ok, str, wpError, type Router } from '../http.ts';
import { allProductIds, sendStockChanged } from '../revalidate.ts';
import {
  customerByEmail,
  customerFrom,
  exhaust,
  purchasable,
  reset,
  state,
  type OrderStatus,
} from '../state.ts';
import { revokeAll } from './auth.ts';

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

  /**
   * A paid order of one Laptop Sleeve Bag in Slate (stock not managed), for tests about orders rather than
   * checkout. { email, customerId?, status? (default processing) }. Answers { id, key, number }.
   */
  r.post('/__test/order', (ctx) => {
    const b = bodyObject(ctx);
    const customer = state.customers.get(int(b.customerId) ?? -1) ?? null;
    const email = customer?.email ?? str(b.email);
    const status = (str(b.status) || 'processing') as OrderStatus;
    if (!email || !STATUSES.includes(status))
      return wpError('mock_bad_request', 'Send { email or customerId, status? }', 400);
    const item = purchasable(1131)!;
    const id = state.nextOrderId++;
    const total = item.product.price * 100;
    const [first = 'Asha', ...rest] = (
      customer ? `${customer.firstName} ${customer.lastName}` : 'Asha Rao'
    ).split(' ');
    const address = {
      first_name: first,
      last_name: rest.join(' '),
      company: '',
      address_1: HOME_ADDRESS.house,
      address_2: HOME_ADDRESS.area,
      city: HOME_ADDRESS.city,
      state: HOME_ADDRESS.state,
      postcode: HOME_ADDRESS.pin,
      country: 'IN',
      phone: HOME_ADDRESS.mobile,
    };
    const order = {
      id,
      key: `wc_order_Test${id}${randomBytes(4).toString('hex')}`,
      status,
      customerId: customer?.id ?? null,
      cartToken: '',
      email,
      billing: { ...address, email },
      shipping: address,
      landmark: '',
      newsletter: false,
      lines: [
        {
          line: state.nextLineId++,
          id: item.id,
          productId: item.product.id,
          name: item.product.name,
          slug: item.product.slug,
          colour: 'Slate',
          quantity: 1,
          total,
          image: null,
        },
      ],
      coupons: [],
      totals: { subtotal: total, discount: 0, shipping: 0, total },
      paymentMethod: 'upi',
      razorpayOrderId: `order_Test${id}`,
      razorpayPaymentId: `pay_Test${id}`,
      dateCreated: new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00'),
      cartHash: '',
    };
    state.orders.set(id, order);
    return ok({ id, key: order.key, number: String(id) });
  });

  /** { email }: ends every session of that customer, as a password reset elsewhere would. */
  r.post('/__test/sessions/revoke', (ctx) => {
    const customer = customerByEmail(str(bodyObject(ctx).email));
    if (!customer) return wpError('mock_bad_request', 'Unknown customer.', 400);
    revokeAll(customer.id);
    return ok({ revoked: true });
  });

  /** Emails the mock "sent", oldest first; ?to= keeps one recipient's. */
  r.get('/__test/emails', (ctx) => {
    const to = ctx.query.get('to')?.toLowerCase();
    return ok(state.emails.filter((e) => !to || e.to.toLowerCase() === to));
  });
}
