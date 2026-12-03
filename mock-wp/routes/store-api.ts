/**
 * WooCommerce Store API (/wp-json/wc/store/v1), with prakriti-headless's changes to it:
 * quantity limit of 10, coupon wording and attempt limit (includes/cart.php), checkout address rules and
 * attempt limit (includes/checkout.php), India only (prakriti-headless.php).
 */
import { createHash, randomBytes } from 'node:crypto';
import { CATEGORIES, COLOURS, MATERIALS, PRODUCTS, type ProductFixture } from '../fixtures/catalogue.ts';
import { INDIA_STATES } from '../fixtures/states.ts';
import { bodyObject, int, listParam, ok, str, wpError, type Ctx, type Reply, type Router } from '../http.ts';
import {
  bump,
  isInStock,
  itemName,
  maxQuantity,
  priceOf,
  purchasable,
  stockOf,
  state,
  type Address,
  type Cart,
  type Order,
} from '../state.ts';
import {
  cartJson,
  cartTotals,
  categoryJson,
  couponError,
  findCoupon,
  imageUrl,
  productJson,
  productPrice,
  productRating,
  productStockStatus,
  reviewsJson,
} from '../views.ts';
import { currentCustomerId } from './auth.ts';

const STORE = '/wp-json/wc/store/v1';
const TEN_MINUTES = 10 * 60 * 1000;
const TEXT_MAX = 120;

/* ---------- Products ---------- */

function visibleFor(p: ProductFixture, visibility: string | null): boolean {
  if (!visibility) return true; // The Store API returns hidden products when catalog_visibility is left out.
  if (p.visibility === 'hidden') return false;
  return (
    visibility === 'catalog' || visibility === 'search' || visibility === 'visible' || visibility === 'any'
  );
}

/** Products matching a Store API product query, before sorting and paging. */
function matching(q: URLSearchParams): ProductFixture[] {
  const visibility = q.get('catalog_visibility');
  const slug = q.get('slug');
  const include = q.get('include')?.split(',').map(Number).filter(Number.isInteger);
  const categories = q
    .get('category')
    ?.split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  const stockStatuses = listParam(q, 'stock_status');
  const min = q.has('min_price') ? Number(q.get('min_price')) : null;
  const max = q.has('max_price') ? Number(q.get('max_price')) : null;

  const attributeFilters: { taxonomy: string; slugs: string[] }[] = [];
  for (let i = 0; q.has(`attributes[${i}][attribute]`); i++) {
    attributeFilters.push({
      taxonomy: q.get(`attributes[${i}][attribute]`) ?? '',
      slugs: listParam(q, `attributes[${i}][slug]`),
    });
  }

  return PRODUCTS.filter((p) => {
    if (!visibleFor(p, visibility)) return false;
    if (slug !== null && p.slug !== slug) return false;
    if (include && !include.includes(p.id)) return false;
    if (categories?.length) {
      const cat = CATEGORIES.find((c) => c.slug === p.category)!;
      if (!categories.includes(cat.slug) && !categories.includes(String(cat.id))) return false;
    }
    const price = productPrice(p);
    if (min !== null && price < min) return false;
    if (max !== null && price > max) return false;
    if (stockStatuses.length && !stockStatuses.includes(productStockStatus(p))) return false;
    for (const f of attributeFilters) {
      const terms = f.taxonomy === 'pa_colour' ? p.variations.map((v) => v.colour) : [p.material];
      if (!f.slugs.some((s) => (terms as string[]).includes(s))) return false;
    }
    return true;
  });
}

function sorted(list: ProductFixture[], q: URLSearchParams): ProductFixture[] {
  const orderby = q.get('orderby') ?? 'date';
  const dir = (q.get('order') ?? (orderby === 'menu_order' ? 'asc' : 'desc')) === 'asc' ? 1 : -1;
  const key = (p: ProductFixture): number => {
    switch (orderby) {
      case 'price':
        return productPrice(p);
      case 'popularity':
        return p.totalSales;
      case 'rating':
        return productRating(p).average;
      case 'date':
        return Date.parse(p.dateCreated);
      default:
        return p.menuOrder;
    }
  };
  return [...list].sort((a, b) => dir * (key(a) - key(b)) || a.menuOrder - b.menuOrder);
}

function fieldsOnly(item: Record<string, unknown>, fields: string | null) {
  if (!fields) return item;
  return Object.fromEntries(fields.split(',').map((f) => [f, item[f]]));
}

function listProducts(ctx: Ctx): Reply {
  const list = sorted(matching(ctx.query), ctx.query);
  const perPage = Math.min(Math.max(int(ctx.query.get('per_page')) ?? 10, 1), 100);
  const page = Math.max(int(ctx.query.get('page')) ?? 1, 1);
  const slice = list.slice((page - 1) * perPage, page * perPage);
  return ok(
    slice.map((p) => fieldsOnly(productJson(p), ctx.query.get('_fields'))),
    { 'X-WP-Total': String(list.length), 'X-WP-TotalPages': String(Math.ceil(list.length / perPage)) },
  );
}

function collectionData(ctx: Ctx): Reply {
  const q = ctx.query;
  const list = matching(q);
  const count = (pred: (p: ProductFixture) => boolean) => list.filter(pred).length;

  const taxonomies = listParam(q, 'calculate_taxonomy_counts');
  const attributeTaxonomies: string[] = [];
  for (let i = 0; q.has(`calculate_attribute_counts[${i}][taxonomy]`); i++) {
    attributeTaxonomies.push(q.get(`calculate_attribute_counts[${i}][taxonomy]`) ?? '');
  }

  const attributeCounts = attributeTaxonomies.flatMap((taxonomy): { term: number; count: number }[] => {
    if (taxonomy === 'pa_colour') {
      return Object.values(COLOURS)
        .map((c) => ({ term: c.id, count: count((p) => p.variations.some((v) => v.colour === c.slug)) }))
        .filter((c) => c.count > 0);
    }
    if (taxonomy === 'pa_material') {
      return Object.values(MATERIALS)
        .map((m) => ({ term: m.id, count: count((p) => p.material === m.slug) }))
        .filter((m) => m.count > 0);
    }
    return [];
  });

  return ok({
    price_range: null,
    attribute_counts: attributeTaxonomies.length ? attributeCounts : null,
    rating_counts: null,
    stock_status_counts:
      q.get('calculate_stock_status_counts') === '1'
        ? (['instock', 'outofstock', 'onbackorder'] as const).map((status) => ({
            status,
            count: count((p) => productStockStatus(p) === status),
          }))
        : null,
    taxonomy_counts: taxonomies.includes('product_cat')
      ? CATEGORIES.map((c) => ({ term: c.id, count: count((p) => p.category === c.slug) })).filter(
          (c) => c.count,
        )
      : null,
  });
}

/* ---------- Cart ---------- */

const lineKey = (id: number) => createHash('md5').update(`prakriti-e2e-line-${id}`).digest('hex');
const newCartToken = () => `ct_${randomBytes(24).toString('hex')}`;

function newCart(customerId: number | null): Cart {
  const cart: Cart = { token: newCartToken(), customerId, lines: [], coupons: [], draftOrderId: null };
  state.carts.set(cart.token, cart);
  return cart;
}

/**
 * Every Store API cart route loads the cart and then calls normalize_cart(), which sets each line to the
 * nearest quantity within its limits (WooCommerce 11.3.0, Routes/V1/AbstractCartRoute.php line 225,
 * Utilities/CartController.php normalize_cart, QuantityLimits.php normalize_cart_item_quantity). So a line
 * above the stock left is lowered to it on the next read. The quantity the shopper chose stays
 * (prakriti-headless records it only on add-item and update-item), so the storefront can say what changed.
 */
function normalise(cart: Cart): void {
  for (const line of cart.lines) {
    const max = maxQuantity(stockOf(line.id));
    if (line.quantity > max) line.quantity = max;
  }
}

/**
 * WooCommerce's cart hash (WC_Cart::get_cart_hash): changes with the items, quantities, prices and coupons.
 * An unpaid order is reused only while its cart hash matches the cart's.
 */
function cartHash(cart: Cart): string {
  const shape = {
    lines: cart.lines.map((l) => [l.id, l.quantity, priceOf(l.id)]),
    coupons: [...cart.coupons].sort(),
    total: cartTotals(cart).total,
  };
  return createHash('md5').update(JSON.stringify(shape)).digest('hex');
}

/**
 * The cart for this request.
 * - A Cart-Token WooCommerce knows: that cart. A customer's cart answers only with that customer's login
 *   (prakriti-headless: 403 prakriti_cart_token_forbidden).
 * - No usable token, signed in: the customer's own cart, kept with the account (the storefront reads it this
 *   way at sign-in, before copying the guest bag in).
 * - No usable token, guest: reads start a new cart; writes are refused ("missing nonce").
 */
function loadCart(ctx: Ctx, write: boolean): Cart | Reply {
  const customerId = currentCustomerId(ctx);
  const cart = ctx.cartToken ? state.carts.get(ctx.cartToken) : undefined;
  if (cart?.customerId && cart.customerId !== customerId) {
    return wpError('prakriti_cart_token_forbidden', 'This cart belongs to a signed-in customer.', 403);
  }
  if (cart) {
    normalise(cart);
    return cart;
  }
  if (customerId && !write) {
    const own = state.carts.get(state.customerCarts.get(customerId) ?? '');
    if (own) {
      normalise(own);
      return own;
    }
    const created = newCart(customerId);
    state.customerCarts.set(customerId, created.token);
    return created;
  }
  if (write) {
    return wpError(
      'woocommerce_rest_missing_nonce',
      'Missing the Nonce header. This endpoint requires a valid nonce.',
      401,
    );
  }
  return newCart(null);
}

const isReply = (x: Cart | Reply): x is Reply => !('token' in x && 'lines' in x);

const cartReply = (cart: Cart, status = 200): Reply => ({
  status,
  body: cartJson(cart),
  headers: { 'Cart-Token': cart.token },
});

/** Counts one attempt per client IP and per cart, like prakriti_headless_attempt_limited(). */
function attemptLimited(action: string, ctx: Ctx, max: number): boolean {
  const keys = [`${action}|ip|${ctx.clientIp}`];
  if (ctx.cartToken || currentCustomerId(ctx)) {
    keys.push(`${action}|cart|${ctx.cartToken ?? `user:${currentCustomerId(ctx)}`}`);
  }
  let limited = false;
  for (const key of keys) limited = bump(key, TEN_MINUTES) >= max || limited;
  return limited;
}

/*
 * Quantity and stock checks, in WooCommerce 11.3.0's order (src/StoreApi/Utilities/CartController.php and
 * QuantityLimits.php):
 *   add-item:    out of stock, then not enough stock for (in the bag + asked), then, for a line already in
 *                the bag, the line maximum; a new line is quietly lowered to the maximum
 *   update-item: only the line minimum and maximum (no separate stock error: the maximum is the stock left)
 * The BFF (src/server/bag.ts) branches on woocommerce_rest_product_partially_out_of_stock and
 * invalid_quantity; every other code reaches the shopper as a worded message.
 */

function outOfStock(id: number): Reply | null {
  if (isInStock(stockOf(id))) return null;
  return wpError(
    'woocommerce_rest_product_out_of_stock',
    `You cannot add &quot;${itemName(id)}&quot; to the cart because the product is out of stock.`,
    400,
  );
}

function notEnoughStock(id: number, quantity: number): Reply | null {
  const s = stockOf(id);
  if (s.stock === null || s.backorders || s.stock >= quantity) return null;
  return wpError(
    'woocommerce_rest_product_partially_out_of_stock',
    `You cannot add that amount of &quot;${itemName(id)}&quot; to the cart because there is not enough stock (${s.stock} remaining).`,
    400,
  );
}

/** QuantityLimits::validate_cart_item_quantity(). WooCommerce's sentences have no full stop. */
function outsideLimits(id: number, quantity: number): Reply | null {
  const max = maxQuantity(stockOf(id));
  if (quantity < 1) {
    return wpError(
      'invalid_quantity',
      `The minimum quantity of &quot;${itemName(id)}&quot; allowed in the cart is 1`,
      400,
    );
  }
  if (quantity > max) {
    return wpError(
      'invalid_quantity',
      `The maximum quantity of &quot;${itemName(id)}&quot; allowed in the cart is ${max}`,
      400,
    );
  }
  return null;
}

function addItem(ctx: Ctx): Reply {
  const cart = loadCart(ctx, true);
  if (isReply(cart)) return cart;
  const b = bodyObject(ctx);
  const id = int(b.id);
  const quantity = int(b.quantity) ?? 1;
  if (id === null || !purchasable(id)) {
    return wpError('woocommerce_rest_cart_invalid_product', 'This product cannot be added to the cart.', 400);
  }
  if (quantity <= 0) {
    return wpError(
      'woocommerce_rest_product_invalid_quantity',
      `You cannot add &quot;${itemName(id)}&quot; with a quantity less than or equal to 0 to the cart.`,
      400,
    );
  }
  const line = cart.lines.find((l) => l.id === id);
  const problem = outOfStock(id) ?? notEnoughStock(id, (line?.quantity ?? 0) + quantity);
  if (problem) return problem;
  if (line) {
    const wanted = line.quantity + quantity;
    const limit = outsideLimits(id, wanted);
    if (limit) return limit;
    line.quantity = wanted;
    line.chosenQuantity = wanted;
  } else {
    const added = Math.min(quantity, maxQuantity(stockOf(id)));
    cart.lines.push({
      key: lineKey(id),
      id,
      quantity: added,
      addedPrice: priceOf(id),
      chosenQuantity: added,
    });
  }
  return cartReply(cart, 201);
}

function updateItem(ctx: Ctx): Reply {
  const cart = loadCart(ctx, true);
  if (isReply(cart)) return cart;
  const b = bodyObject(ctx);
  const line = cart.lines.find((l) => l.key === str(b.key));
  if (!line) return wpError('woocommerce_rest_cart_invalid_key', 'Cart item does not exist.', 409);
  const quantity = int(b.quantity) ?? 0;
  const limit = outsideLimits(line.id, quantity);
  if (limit) return limit;
  line.quantity = quantity;
  line.chosenQuantity = quantity;
  return cartReply(cart);
}

function removeItem(ctx: Ctx): Reply {
  const cart = loadCart(ctx, true);
  if (isReply(cart)) return cart;
  const key = str(bodyObject(ctx).key);
  if (!cart.lines.some((l) => l.key === key)) {
    return wpError('woocommerce_rest_cart_invalid_key', 'Cart item no longer exists or is invalid.', 409);
  }
  cart.lines = cart.lines.filter((l) => l.key !== key);
  return cartReply(cart);
}

const COUPON_NOT_FOUND = 'We could not find that code. Check the spelling and try again.';

function applyCoupon(ctx: Ctx): Reply {
  // prakriti-headless counts the attempt before WooCommerce looks at the code; the 11th gets "not found".
  if (attemptLimited('coupon', ctx, 10)) {
    return wpError('woocommerce_rest_cart_coupon_error', COUPON_NOT_FOUND, 400);
  }
  const cart = loadCart(ctx, true);
  if (isReply(cart)) return cart;
  const code = str(bodyObject(ctx).code).trim().toLowerCase();
  if (!code) return wpError('woocommerce_rest_cart_coupon_error', 'Enter a discount code.', 400);
  if (cart.coupons.includes(code)) {
    return wpError(
      'woocommerce_rest_cart_coupon_error',
      `Coupon code "${code}" has already been applied.`,
      400,
    );
  }
  const error = couponError(code, cart);
  if (error) return wpError('woocommerce_rest_cart_coupon_error', error, 400);
  cart.coupons.push(findCoupon(code)!.code);
  return cartReply(cart);
}

function removeCoupon(ctx: Ctx): Reply {
  const cart = loadCart(ctx, true);
  if (isReply(cart)) return cart;
  const code = str(bodyObject(ctx).code).trim().toLowerCase();
  if (!cart.coupons.includes(code)) {
    return wpError(
      'woocommerce_rest_cart_coupon_invalid_code',
      'Coupon cannot be removed because it is not already applied to the cart.',
      409,
    );
  }
  cart.coupons = cart.coupons.filter((c) => c !== code);
  return cartReply(cart);
}

/** prakriti-headless: { namespace: 'prakriti', data: { acknowledge: [keys] } } stores the current price and quantity. */
function cartExtensions(ctx: Ctx): Reply {
  const cart = loadCart(ctx, true);
  if (isReply(cart)) return cart;
  const b = bodyObject(ctx);
  if (str(b.namespace) !== 'prakriti') {
    return wpError('woocommerce_rest_cart_extensions_error', 'There is no such namespace registered.', 400);
  }
  const data = b.data && typeof b.data === 'object' ? (b.data as { acknowledge?: unknown }) : {};
  const keys = Array.isArray(data.acknowledge) ? data.acknowledge.map(String) : [];
  for (const line of cart.lines) {
    if (!keys.includes(line.key)) continue;
    line.addedPrice = priceOf(line.id);
    line.chosenQuantity = line.quantity;
  }
  return cartReply(cart);
}

/* ---------- Checkout ---------- */

const digits = (v: unknown) => str(v).replace(/\D/g, '');
const mobile = (v: unknown) => {
  const d = digits(v);
  return d.length === 12 && d.startsWith('91') ? d.slice(2) : d;
};
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

/** prakriti_headless_address_errors(): field => message, with WordPress's field names. */
export function addressErrors(a: Record<string, unknown>, email: string | null): Record<string, string> {
  const text = (key: string) => str(a[key]).trim();
  const errors: Record<string, string> = {};
  if (!`${text('first_name')} ${text('last_name')}`.trim()) errors.name = 'Enter your full name.';
  const phone = mobile(a.phone);
  if (!phone) errors.phone = 'Enter a 10-digit mobile number.';
  else if (!/^[6-9]\d{9}$/.test(phone))
    errors.phone = 'Enter a valid 10-digit mobile number, like 98765 43210.';
  if (email !== null && !isEmail(email)) errors.email = 'Enter an email address like name@example.com.';
  const pin = digits(a.postcode);
  if (!pin) errors.postcode = 'Enter a 6-digit PIN code.';
  else if (!/^[1-9]\d{5}$/.test(pin)) errors.postcode = 'Enter a valid 6-digit PIN code, like 411001.';
  const required: Record<string, string> = {
    address_1: 'Enter your flat or house number.',
    address_2: 'Enter your area or street.',
    city: 'Enter your city.',
  };
  for (const [key, message] of Object.entries(required)) if (!text(key)) errors[key] = message;
  for (const key of ['first_name', 'last_name', 'address_1', 'address_2', 'city']) {
    if (text(key).length > TEXT_MAX)
      errors[key === 'last_name' ? 'name' : key] = 'Keep this shorter, please.';
  }
  if (!INDIA_STATES[str(a.state)]) errors.state = 'Choose your state or union territory.';
  if (str(a.country) !== 'IN') errors.country = 'We only deliver within India.';
  return errors;
}

const asAddress = (a: Record<string, unknown>): Address => ({
  first_name: str(a.first_name),
  last_name: str(a.last_name),
  company: str(a.company),
  address_1: str(a.address_1),
  address_2: str(a.address_2),
  city: str(a.city),
  state: str(a.state),
  postcode: str(a.postcode),
  country: str(a.country),
  phone: str(a.phone),
  ...(a.email !== undefined ? { email: str(a.email) } : {}),
});

const orderKey = () =>
  `wc_order_${randomBytes(10)
    .toString('base64')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 13)}`;
const atom = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, '+00:00');

function checkout(ctx: Ctx): Reply {
  const b = bodyObject(ctx);
  const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
  const billing = obj(b.billing_address);
  const shipping = obj(b.shipping_address);

  for (const [field, address] of [
    ['billing_address', billing],
    ['shipping_address', shipping],
  ] as const) {
    const country = str(address.country).trim().toUpperCase();
    if (country && country !== 'IN') {
      return wpError(
        'prakriti_india_only',
        'We only deliver within India. Please enter an address in India.',
        400,
        { field, country },
      );
    }
  }

  if (attemptLimited('checkout', ctx, 10)) {
    return wpError('prakriti_checkout_limited', 'Please wait a few minutes and try again.', 429);
  }

  const ext = obj(obj(b.extensions).prakriti);
  const fields = {
    ...addressErrors(billing, str(billing.email)),
    ...addressErrors(shipping, null),
    ...(str(ext.landmark).length > TEXT_MAX ? { landmark: 'Keep this shorter, please.' } : {}),
  };
  if (Object.keys(fields).length) {
    return wpError('prakriti_invalid_address', 'Check the delivery details.', 400, { fields });
  }

  const cart = loadCart(ctx, true);
  if (isReply(cart)) return cart;
  if (!cart.lines.length)
    return wpError('woocommerce_rest_cart_empty', 'Cannot create order from empty cart.', 400);
  for (const line of cart.lines) {
    const problem = outOfStock(line.id) ?? notEnoughStock(line.id, line.quantity);
    if (problem) return problem;
  }
  if (str(b.payment_method) !== 'prakriti_razorpay') {
    return wpError(
      'woocommerce_rest_invalid_payment_method',
      'The selected payment method is not available.',
      400,
    );
  }

  const totals = cartTotals(cart);
  const lines = cart.lines.map((l) => {
    const item = purchasable(l.id)!;
    return {
      line: state.nextLineId++,
      id: l.id,
      productId: item.product.id,
      name: item.product.name,
      slug: item.product.slug,
      colour: item.colour ? COLOURS[item.colour].name : '',
      quantity: l.quantity,
      total: priceOf(l.id) * l.quantity,
      image: imageUrl(item.colour ?? 'natural'),
    };
  });

  /*
   * The session's order is reused (and brought up to date) only while it needs payment and its cart hash
   * matches the cart; otherwise WooCommerce creates a new order and leaves the old one as it was
   * (WooCommerce 11.3.0, Utilities/DraftOrderTrait.php is_valid_draft_order, Routes/V1/Checkout.php
   * create_or_update_draft_order). The storefront cancels a stale one first through /checkout/release.
   */
  const hash = cartHash(cart);
  const draft = cart.draftOrderId ? state.orders.get(cart.draftOrderId) : undefined;
  const reuse =
    draft && (draft.status === 'pending' || draft.status === 'failed') && draft.cartHash === hash
      ? draft
      : undefined;
  const order: Order = {
    id: reuse?.id ?? state.nextOrderId++,
    key: reuse?.key ?? orderKey(),
    status: 'pending',
    customerId: currentCustomerId(ctx),
    cartToken: cart.token,
    email: str(billing.email),
    billing: asAddress(billing),
    shipping: asAddress(shipping),
    landmark: str(ext.landmark),
    newsletter: ext.newsletter === true,
    lines,
    coupons: [...cart.coupons],
    totals: { subtotal: totals.items, discount: totals.discount, shipping: 0, total: totals.total },
    paymentMethod: '',
    // Same cart hash, so the same total: the Razorpay order stays valid.
    razorpayOrderId: reuse?.razorpayOrderId ?? null,
    razorpayPaymentId: null,
    dateCreated: reuse?.dateCreated ?? atom(new Date()),
    cartHash: hash,
  };
  state.orders.set(order.id, order);
  cart.draftOrderId = order.id;

  return {
    status: 200,
    headers: { 'Cart-Token': cart.token },
    body: {
      order_id: order.id,
      status: order.status,
      order_key: order.key,
      order_number: String(order.id),
      customer_note: '',
      customer_id: order.customerId ?? 0,
      billing_address: order.billing,
      shipping_address: order.shipping,
      payment_method: 'prakriti_razorpay',
      payment_result: { payment_status: 'pending', payment_details: [], redirect_url: '' },
      extensions: {},
    },
  };
}

export function storeApiRoutes(r: Router): void {
  r.get(`${STORE}/products`, listProducts);
  r.get(`${STORE}/products/collection-data`, collectionData);
  r.get(`${STORE}/products/categories`, (ctx) =>
    ok(CATEGORIES.map((c) => fieldsOnly(categoryJson(c), ctx.query.get('_fields')))),
  );
  r.get(`${STORE}/products/reviews`, (ctx) => {
    const productId = int(ctx.query.get('product_id'));
    const perPage = Math.min(int(ctx.query.get('per_page')) ?? 10, 100);
    const all = reviewsJson(productId);
    return ok(all.slice(0, perPage), { 'X-WP-Total': String(all.length) });
  });
  r.get(`${STORE}/products/:id`, (ctx) => {
    const p = PRODUCTS.find((x) => String(x.id) === ctx.params.id);
    return p
      ? ok(productJson(p))
      : wpError('woocommerce_rest_product_invalid_id', 'Invalid product ID.', 404);
  });

  r.get(`${STORE}/cart`, (ctx) => {
    const cart = loadCart(ctx, false);
    return isReply(cart) ? cart : cartReply(cart);
  });
  r.post(`${STORE}/cart/add-item`, addItem);
  r.post(`${STORE}/cart/update-item`, updateItem);
  r.post(`${STORE}/cart/remove-item`, removeItem);
  r.post(`${STORE}/cart/apply-coupon`, applyCoupon);
  r.post(`${STORE}/cart/remove-coupon`, removeCoupon);
  r.post(`${STORE}/cart/extensions`, cartExtensions);
  r.post(`${STORE}/checkout`, checkout);
}
