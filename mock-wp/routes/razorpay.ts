/**
 * prakriti-headless's Razorpay routes (includes/razorpay.php), without Razorpay: the mock creates the
 * Razorpay order itself and checks signatures with a dummy key secret, the way Razorpay signs them:
 * HMAC-SHA256 of "<razorpay_order_id>|<razorpay_payment_id>", hex.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } from '../../support/env.ts';
import { SITE_TITLE } from '../fixtures/settings.ts';
import { bodyObject, int, ok, str, wpError, type Ctx, type Reply, type Router } from '../http.ts';
import { isInStock, stockOf, state } from '../state.ts';
import { orderFor } from './checkout.ts';

const PLUGIN = '/wp-json/prakriti/v1';
const alnum = (n: number) =>
  randomBytes(n * 2)
    .toString('base64')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, n);

export const razorpaySignature = (orderId: string, paymentId: string) =>
  createHmac('sha256', RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

function session(ctx: Ctx): Reply {
  const b = bodyObject(ctx);
  const order = orderFor(int(b.order_id), str(b.order_key));
  if (!order) return wpError('prakriti_razorpay_order', 'Unknown order.', 404);
  if (order.status !== 'pending') {
    return wpError('prakriti_razorpay_paid', 'This order does not need payment.', 409);
  }
  order.razorpayOrderId ??= `order_${alnum(14)}`;
  const name = `${order.billing.first_name} ${order.billing.last_name}`.trim();
  return ok({
    key_id: RAZORPAY_KEY_ID,
    razorpay_order_id: order.razorpayOrderId,
    amount: order.totals.total,
    currency: 'INR',
    name: SITE_TITLE,
    description: `Order ${order.id}`,
    prefill: { name, email: order.email, contact: order.billing.phone },
  });
}

function signatureMatches(orderId: string, paymentId: string, signature: string): boolean {
  const expected = Buffer.from(razorpaySignature(orderId, paymentId));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

function confirm(ctx: Ctx): Reply {
  const b = bodyObject(ctx);
  const order = orderFor(int(b.order_id), str(b.order_key));
  const rzpOrder = str(b.razorpay_order_id);
  const paymentId = str(b.razorpay_payment_id);
  if (!order || !order.razorpayOrderId || order.razorpayOrderId !== rzpOrder) {
    return wpError('prakriti_razorpay_order', 'Unknown order or Razorpay order.', 404);
  }
  if (!signatureMatches(rzpOrder, paymentId, str(b.razorpay_signature))) {
    return wpError('prakriti_razorpay_signature', 'The payment signature does not match.', 400);
  }
  if (order.status !== 'pending') {
    return ok({ result: order.status === 'on-hold' ? 'on_hold' : 'already_paid' });
  }
  // Paid: WooCommerce moves the order to Processing and takes the stock.
  order.status = 'processing';
  order.paymentMethod = 'upi';
  order.razorpayPaymentId = paymentId;
  for (const line of order.lines) {
    const s = stockOf(line.id);
    if (s.stock !== null && isInStock(s)) state.stock.set(line.id, { ...s, stock: s.stock - line.quantity });
  }
  return ok({ result: 'paid' });
}

export function razorpayRoutes(r: Router): void {
  r.post(`${PLUGIN}/razorpay/session`, session);
  r.post(`${PLUGIN}/razorpay/confirm`, confirm);
}
