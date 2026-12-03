/**
 * The customer's own data (prakriti-headless includes/account.php, wishlist.php, reviews.php), in the shapes
 * of storefront src/lib/account/view.ts, lib/wishlist/schemas.ts and lib/reviews/form.ts. Every member route
 * takes the customer from the Bearer token, never from the request: another customer's order or address is
 * "not found". Also /track, for guests.
 */
import { randomBytes } from 'node:crypto';
import { bodyObject, int, ok, str, wpError, type Ctx, type Reply, type Router } from '../http.ts';
import { bump, purchasable, state, type Customer, type Order, type SavedAddress } from '../state.ts';
import { CURRENCY, orderJson } from '../views.ts';
import { requireCustomer, sendEmail } from './auth.ts';
import { addressErrors } from './store-api.ts';

const PLUGIN = '/wp-json/prakriti/v1';
const MINUTE = 60 * 1000;
const TEXT_MAX = 120;
const LABEL_MAX = 40;
const ADDRESS_MAX = 10;
const WISHLIST_MAX = 50;

const currency = {
  currency_code: CURRENCY.currency_code,
  currency_minor_unit: CURRENCY.currency_minor_unit,
  currency_decimal_separator: CURRENCY.currency_decimal_separator,
  currency_thousand_separator: CURRENCY.currency_thousand_separator,
  currency_prefix: CURRENCY.currency_prefix,
  currency_suffix: CURRENCY.currency_suffix,
};

const invalidFields = (fields: Record<string, string>) =>
  wpError('prakriti_invalid_fields', 'Check the highlighted fields.', 400, { fields });
const tooMany = () => wpError('prakriti_account_limited', 'Please wait a few minutes and try again.', 429);
const limited = (keys: string[], max: number, windowMs: number) => {
  let over = false;
  for (const key of keys) over = bump(`account|${key}`, windowMs) >= max || over;
  return over;
};

const digits = (v: unknown) => str(v).replace(/\D/g, '');
/** prakriti_headless_mobile(): digits only; 12 digits starting 91 lose the 91. */
const mobile = (v: unknown) => {
  const d = digits(v);
  return d.length === 12 && d.startsWith('91') ? d.slice(2) : d;
};

/** Every order of the customer's, newest first (any status but a checkout draft). */
const customerOrders = (customer: Customer): Order[] =>
  [...state.orders.values()]
    .filter((o) => o.customerId === customer.id)
    .sort((a, b) => b.dateCreated.localeCompare(a.dateCreated) || b.id - a.id);

function orderRow(o: Order) {
  return {
    id: o.id,
    number: String(o.id),
    status: o.status,
    date_created: o.dateCreated,
    quantity: o.lines.reduce((n, l) => n + l.quantity, 0),
    total: String(o.totals.total),
    has_tracking: false,
  };
}

function profile(customer: Customer) {
  const orders = customerOrders(customer);
  return {
    first_name: customer.firstName,
    last_name: customer.lastName,
    email: customer.email,
    mobile: customer.mobile,
    marketing: { opted_in: customer.marketing, at: '' },
    order_count: orders.length,
    address_count: customer.addresses.length,
    latest_order: orders[0] ? orderRow(orders[0]) : null,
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

/* ---------- Profile ---------- */

function updateProfile(customer: Customer, ctx: Ctx): Reply {
  const b = bodyObject(ctx);
  const first = str(b.first_name).trim();
  const last = str(b.last_name).trim();
  const phone = mobile(b.mobile);
  const errors: Record<string, string> = {};
  if (!first) errors.first_name = 'Enter your first name.';
  else if (first.length > TEXT_MAX) errors.first_name = 'Keep this shorter, please.';
  if (last.length > TEXT_MAX) errors.last_name = 'Keep this shorter, please.';
  if (phone && !/^[6-9]\d{9}$/.test(phone)) {
    errors.mobile = 'Enter a valid 10-digit mobile number, like 98765 43210.';
  }
  if (Object.keys(errors).length) return invalidFields(errors);
  customer.firstName = first;
  customer.lastName = last;
  customer.mobile = phone;
  if (typeof b.marketing === 'boolean') customer.marketing = b.marketing;
  return ok(profile(customer));
}

/* ---------- Address book ---------- */

/** prakriti_headless_address_from_request(): the checkout rules, with the address book's field names. */
function addressFromRequest(ctx: Ctx): [Omit<SavedAddress, 'id' | 'is_default'>, Record<string, string>] {
  const b = bodyObject(ctx);
  const a = {
    label: str(b.label).trim(),
    name: str(b.name).trim(),
    mobile: mobile(b.mobile),
    house: str(b.house).trim(),
    area: str(b.area).trim(),
    landmark: str(b.landmark).trim(),
    city: str(b.city).trim(),
    state: str(b.state).trim().toUpperCase(),
    pin: digits(b.pin),
  };
  const checks = addressErrors(
    {
      first_name: a.name,
      last_name: '',
      phone: a.mobile,
      postcode: a.pin,
      address_1: a.house,
      address_2: a.area,
      city: a.city,
      state: a.state,
      country: 'IN',
    },
    null,
  );
  const names: Record<string, string> = {
    name: 'name',
    phone: 'mobile',
    postcode: 'pin',
    address_1: 'house',
    address_2: 'area',
    city: 'city',
    state: 'state',
  };
  const errors: Record<string, string> = {};
  for (const [field, message] of Object.entries(checks)) errors[names[field] ?? field] = message;
  if (a.landmark.length > TEXT_MAX) errors.landmark = 'Keep this shorter, please.';
  if (a.label.length > LABEL_MAX) errors.label = 'Keep this shorter, please.';
  return [a, errors];
}

/** prakriti_headless_save_addresses(): one default (the first, if none). */
function saveBook(customer: Customer, book: SavedAddress[]): Reply {
  if (book.length && !book.some((a) => a.is_default)) book[0]!.is_default = true;
  customer.addresses = book;
  return ok({ addresses: book });
}

const unknownAddress = () => wpError('prakriti_address_unknown', 'We could not find that address.', 404);

function addAddress(customer: Customer, ctx: Ctx): Reply {
  const book = [...customer.addresses];
  if (book.length >= ADDRESS_MAX) {
    return wpError(
      'prakriti_address_limit',
      'You can save up to 10 addresses. Delete one to add another.',
      400,
    );
  }
  const [address, errors] = addressFromRequest(ctx);
  if (Object.keys(errors).length) return invalidFields(errors);
  const isDefault = !book.length || bodyObject(ctx).is_default === true;
  if (isDefault) for (const a of book) a.is_default = false;
  book.push({ id: randomBytes(6).toString('hex'), ...address, is_default: isDefault });
  return saveBook(customer, book);
}

function changeAddress(customer: Customer, ctx: Ctx, change: 'update' | 'delete' | 'default'): Reply {
  const book = customer.addresses.map((a) => ({ ...a }));
  const i = book.findIndex((a) => a.id === ctx.params.id);
  if (i < 0) return unknownAddress();
  if (change === 'delete') {
    book.splice(i, 1);
  } else if (change === 'default') {
    book.forEach((a, j) => (a.is_default = j === i));
  } else {
    const [address, errors] = addressFromRequest(ctx);
    if (Object.keys(errors).length) return invalidFields(errors);
    book[i] = { id: book[i]!.id, ...address, is_default: book[i]!.is_default };
  }
  return saveBook(customer, book);
}

/* ---------- Wishlist ---------- */

/** prakriti_headless_wishlist_entry(): a colour, or a bag without colours; null when unknown. */
function wishEntry(itemId: number | null, added = 0) {
  const item = itemId === null ? null : purchasable(itemId);
  if (!item || itemId === null) return null;
  return {
    product_id: item.product.id,
    item_id: itemId,
    added: added > 0 ? added : Math.floor(Date.now() / 1000),
  };
}

/** Newest first, one entry per item, at most 50. */
function writeWishlist(customer: Customer, items: Customer['wishlist']) {
  const seen = new Set<number>();
  customer.wishlist = [...items]
    .sort((a, b) => b.added - a.added)
    .filter((e) => (seen.has(e.item_id) ? false : (seen.add(e.item_id), true)))
    .slice(0, WISHLIST_MAX);
  return ok({ items: customer.wishlist });
}

function wishlistAdd(customer: Customer, ctx: Ctx): Reply {
  const entry = wishEntry(int(bodyObject(ctx).item_id));
  if (!entry) return wpError('prakriti_wishlist_unknown', 'This bag is no longer available.', 404);
  const items = customer.wishlist.filter((e) => e.item_id !== entry.item_id);
  if (items.length >= WISHLIST_MAX) {
    return wpError('prakriti_wishlist_full', 'Your wishlist is full. Remove a bag to save another.', 400);
  }
  return writeWishlist(customer, [...items, entry]);
}

function wishlistMerge(customer: Customer, ctx: Ctx): Reply {
  const incoming = bodyObject(ctx).items;
  if (!Array.isArray(incoming) || incoming.length > WISHLIST_MAX)
    return invalidFields({ items: 'Up to 50 bags.' });
  const now = Math.floor(Date.now() / 1000);
  const items = [...customer.wishlist];
  for (const raw of incoming as Record<string, unknown>[]) {
    const entry = wishEntry(int(raw?.item_id), Math.min(int(raw?.added) ?? 0, now));
    if (entry) items.push(entry);
  }
  return writeWishlist(customer, items);
}

/* ---------- Guest tracking ---------- */

function track(ctx: Ctx): Reply {
  const b = bodyObject(ctx);
  const number = digits(b.number);
  const email = str(b.email).trim().toLowerCase();
  if (limited([`track|ip|${ctx.clientIp}`, `track|order|${Number(number) || 0}`], 10, 10 * MINUTE))
    return tooMany();
  const order = number && number.length <= 10 ? state.orders.get(Number(number)) : undefined;
  if (!order || order.email.toLowerCase() !== email) {
    return wpError(
      'prakriti_track_not_found',
      'We could not find an order with those details. Check the order number and email.',
      404,
    );
  }
  return ok({
    number: String(order.id),
    status: order.status,
    date_created: order.dateCreated,
    tracking: null,
  });
}

export function accountRoutes(r: Router): void {
  r.get(
    `${PLUGIN}/account/me`,
    member((c) => ok(profile(c))),
  );
  r.patch(`${PLUGIN}/account/me`, member(updateProfile));
  r.post(
    `${PLUGIN}/account/reset-link`,
    member((c) => {
      if (limited([`forgot|email|${c.email}`], 5, 15 * MINUTE)) return tooMany();
      sendEmail('reset', c);
      return ok({ result: 'sent' });
    }),
  );

  r.get(
    `${PLUGIN}/account/orders`,
    member((c) => ok({ orders: customerOrders(c).map(orderRow), currency })),
  );
  r.get(
    `${PLUGIN}/account/orders/:id`,
    member((c, ctx) => {
      const order = state.orders.get(int(ctx.params.id) ?? -1);
      if (!order || order.customerId !== c.id)
        return wpError('prakriti_order_unknown', 'Unknown order.', 404);
      return ok(orderJson(order, true));
    }),
  );

  r.get(
    `${PLUGIN}/account/addresses`,
    member((c) => ok({ addresses: c.addresses })),
  );
  r.post(`${PLUGIN}/account/addresses`, member(addAddress));
  r.post(
    `${PLUGIN}/account/addresses/:id/default`,
    member((c, ctx) => changeAddress(c, ctx, 'default')),
  );
  r.put(
    `${PLUGIN}/account/addresses/:id`,
    member((c, ctx) => changeAddress(c, ctx, 'update')),
  );
  r.delete(
    `${PLUGIN}/account/addresses/:id`,
    member((c, ctx) => changeAddress(c, ctx, 'delete')),
  );

  r.get(
    `${PLUGIN}/account/wishlist`,
    member((c) => ok({ items: c.wishlist })),
  );
  r.post(`${PLUGIN}/account/wishlist/merge`, member(wishlistMerge));
  r.post(`${PLUGIN}/account/wishlist`, member(wishlistAdd));
  r.delete(
    `${PLUGIN}/account/wishlist/:item`,
    member((c, ctx) =>
      writeWishlist(
        c,
        c.wishlist.filter((e) => e.item_id !== int(ctx.params.item)),
      ),
    ),
  );

  // Reviews are not covered by this suite: every customer "has not bought" the bag.
  r.get(
    `${PLUGIN}/reviews/status`,
    member((c) =>
      ok({
        state: 'not_bought',
        review_status: null,
        name: `${c.firstName} ${c.lastName.charAt(0)}.`,
        voted: [],
      }),
    ),
  );

  r.post(`${PLUGIN}/track`, track);
}
