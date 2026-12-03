/** prakriti-headless checkout routes (includes/checkout.php). */
import { INDIA_STATES } from '../fixtures/states.ts';
import { bodyObject, int, ok, str, wpError, type Ctx, type Reply, type Router } from '../http.ts';
import { state, type Order } from '../state.ts';
import { orderJson } from '../views.ts';

const PLUGIN = '/wp-json/prakriti/v1';

/** The order for an id and key, paid through our gateway (every mock order is). */
export function orderFor(id: number | null, key: string): Order | null {
  const order = id === null ? undefined : state.orders.get(id);
  return order && order.key === key ? order : null;
}

/** Cancels an unpaid order the bag no longer matches, unless a payment for it is in progress. */
function release(ctx: Ctx): Reply {
  const b = bodyObject(ctx);
  const order = orderFor(int(b.order_id), str(b.order_key));
  if (!order) return wpError('prakriti_order_unknown', 'Unknown order.', 404);
  if (order.status !== 'pending') {
    return ok({ result: ['processing', 'completed', 'on-hold'].includes(order.status) ? 'paid' : 'closed' });
  }
  order.status = 'cancelled';
  return ok({ result: 'released' });
}

export function checkoutRoutes(r: Router): void {
  r.get(`${PLUGIN}/checkout/states`, () => ok(INDIA_STATES));
  r.post(`${PLUGIN}/checkout/release`, release);
  r.get(`${PLUGIN}/orders/by-key/:key`, (ctx) => {
    const key = ctx.params.key ?? '';
    if (!/^wc_order_[A-Za-z0-9]+$/.test(key)) {
      return wpError('rest_no_route', 'No route was found matching the URL and request method.', 404);
    }
    const order = [...state.orders.values()].find((o) => o.key === key);
    return order ? ok(orderJson(order)) : wpError('prakriti_order_unknown', 'Unknown order.', 404);
  });
}
