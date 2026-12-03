/**
 * The customer's own data (prakriti-headless includes/account.php), in the shapes of storefront
 * src/lib/account/view.ts. Every route takes the customer from the Bearer token, never from the request.
 * Profile and address book for now; orders, address changes and the rest come with the account tests.
 */
import { ok, type Ctx, type Reply, type Router } from '../http.ts';
import { state, type Customer } from '../state.ts';
import { CURRENCY } from '../views.ts';
import { requireCustomer } from './auth.ts';

const PLUGIN = '/wp-json/prakriti/v1';

const currency = {
  currency_code: CURRENCY.currency_code,
  currency_minor_unit: CURRENCY.currency_minor_unit,
  currency_decimal_separator: CURRENCY.currency_decimal_separator,
  currency_thousand_separator: CURRENCY.currency_thousand_separator,
  currency_prefix: CURRENCY.currency_prefix,
  currency_suffix: CURRENCY.currency_suffix,
};

function customerOrders(customer: Customer) {
  return [...state.orders.values()]
    .filter((o) => o.customerId === customer.id && o.status !== 'pending')
    .sort((a, b) => b.dateCreated.localeCompare(a.dateCreated));
}

function profile(customer: Customer) {
  const orders = customerOrders(customer);
  const latest = orders[0];
  return {
    first_name: customer.firstName,
    last_name: customer.lastName,
    email: customer.email,
    mobile: customer.mobile,
    marketing: { opted_in: customer.marketing, at: '' },
    order_count: orders.length,
    address_count: customer.addresses.length,
    latest_order: latest
      ? {
          id: latest.id,
          number: String(latest.id),
          status: latest.status,
          date_created: latest.dateCreated,
          quantity: latest.lines.reduce((n, l) => n + l.quantity, 0),
          total: String(latest.totals.total),
          has_tracking: false,
        }
      : null,
    default_address: customer.addresses.find((a) => a.is_default) ?? null,
    currency,
  };
}

/** Runs `handle` for the signed-in customer, or answers 401 rest_not_logged_in. */
const member =
  (handle: (customer: Customer, ctx: Ctx) => Reply) =>
  (ctx: Ctx): Reply => {
    const id = requireCustomer(ctx);
    return typeof id === 'number' ? handle(state.customers.get(id)!, ctx) : id;
  };

export function accountRoutes(r: Router): void {
  r.get(
    `${PLUGIN}/account/me`,
    member((c) => ok(profile(c))),
  );
  r.get(
    `${PLUGIN}/account/addresses`,
    member((c) => ok({ addresses: c.addresses })),
  );
}
