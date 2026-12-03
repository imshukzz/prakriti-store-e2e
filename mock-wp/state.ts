/**
 * Everything the fake WordPress remembers, in memory. `reset()` puts it back to the fixtures.
 * Amounts are paise (WooCommerce's minor units) throughout.
 */
import { createHash } from 'node:crypto';
import {
  LOW_STOCK_AMOUNT,
  PRODUCTS,
  type ColourSlug,
  type ProductFixture,
  type VariationFixture,
} from './fixtures/catalogue.ts';
import { CUSTOMERS, type AddressFixture, type CustomerFixture } from './fixtures/customers.ts';

export type StockEntry = { stock: number | null; backorders: boolean };

/** Something that can go in the bag: a colour (variation) of a bag, or a bag without colours. */
export type Purchasable = {
  id: number;
  product: ProductFixture;
  variation: VariationFixture | null;
  colour: ColourSlug | null;
  sku: string;
};

export type CartLine = {
  key: string;
  id: number;
  quantity: number;
  /** prakriti-headless keeps the price a line was added at, and the quantity the shopper chose. */
  addedPrice: number;
  chosenQuantity: number;
};

export type Cart = {
  token: string;
  customerId: number | null;
  lines: CartLine[];
  coupons: string[];
  /** The unpaid order WooCommerce reuses when the same bag is checked out again. */
  draftOrderId: number | null;
};

export type Address = {
  first_name: string;
  last_name: string;
  company: string;
  address_1: string;
  address_2: string;
  city: string;
  state: string;
  postcode: string;
  country: string;
  phone: string;
  email?: string;
};

export type OrderStatus =
  'pending' | 'processing' | 'on-hold' | 'completed' | 'cancelled' | 'failed' | 'refunded';

export type OrderLine = {
  line: number;
  id: number;
  productId: number;
  name: string;
  slug: string;
  colour: string;
  quantity: number;
  total: number;
  image: string | null;
};

export type Order = {
  id: number;
  key: string;
  status: OrderStatus;
  customerId: number | null;
  cartToken: string;
  email: string;
  billing: Address;
  shipping: Address;
  landmark: string;
  newsletter: boolean;
  lines: OrderLine[];
  coupons: string[];
  totals: { subtotal: number; discount: number; shipping: number; total: number };
  paymentMethod: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  dateCreated: string;
  /** The cart hash at checkout: WooCommerce reuses an unpaid order only while it still matches. */
  cartHash: string;
};

export type Call = {
  at: string;
  method: string;
  path: string;
  query: string;
  status: number;
  clientIp: string | null;
  hasBffSecret: boolean;
  hasCartToken: boolean;
  hasBearer: boolean;
  body: unknown;
};

export type FailNext = { route: string; status: number };

export type SavedAddress = {
  /** 12 hex characters, as prakriti-headless makes them. */
  id: string;
  label: string;
  name: string;
  mobile: string;
  house: string;
  area: string;
  landmark: string;
  city: string;
  state: string;
  pin: string;
  is_default: boolean;
};

export type Customer = {
  id: number;
  /** WordPress's user_login: random for storefront accounts ("pk" + hex), used in reset links. */
  login: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  mobile: string;
  verified: boolean;
  marketing: boolean;
  addresses: SavedAddress[];
  /** Newest first, one entry per colour, at most 50 (includes/wishlist.php). */
  wishlist: { product_id: number; item_id: number; added: number }[];
};

/** An email the mock "sent": kept for GET /__test/emails, never delivered. */
export type Email = {
  at: string;
  to: string;
  kind: 'verify' | 'exists' | 'welcome' | 'reset';
  subject: string;
  /** The storefront link in it, if any. */
  link: string | null;
};

const hex = (seed: string, length: number) =>
  createHash('sha256').update(seed).digest('hex').slice(0, length);

export function savedAddress(customerId: number, index: number, a: AddressFixture): SavedAddress {
  return {
    id: hex(`address-${customerId}-${index}-${a.label}`, 12),
    label: a.label,
    name: a.name,
    mobile: a.mobile,
    house: a.house,
    area: a.area,
    landmark: a.landmark,
    city: a.city,
    state: a.state,
    pin: a.pin,
    is_default: a.isDefault,
  };
}

export function customerFrom(id: number, c: CustomerFixture): Customer {
  return {
    id,
    login: `pk${hex(`login-${id}-${c.email}`, 16)}`,
    email: c.email,
    password: c.password,
    firstName: c.firstName,
    lastName: c.lastName,
    mobile: c.mobile,
    verified: c.verified,
    marketing: false,
    addresses: c.addresses.map((a, i) => savedAddress(id, i, a)),
    wishlist: [],
  };
}

/** A paid order placed before the run, for a customer with `pastOrder` (an order that is someone else's). */
function pastOrder(id: number, customer: Customer): Order {
  const address = customer.addresses.find((a) => a.is_default) ?? customer.addresses[0];
  const product = PRODUCTS[0]!;
  const variation = product.variations[0]!;
  const [first = '', ...rest] = (address?.name ?? customer.firstName).split(/\s+/);
  const wc: Address = {
    first_name: first,
    last_name: rest.join(' '),
    company: '',
    address_1: address?.house ?? '',
    address_2: address?.area ?? '',
    city: address?.city ?? '',
    state: address?.state ?? '',
    postcode: address?.pin ?? '',
    country: 'IN',
    phone: address?.mobile ?? customer.mobile,
  };
  const total = product.price * 100;
  return {
    id,
    key: `wc_order_Past${id}${hex(`order-${id}`, 8)}`,
    status: 'processing',
    customerId: customer.id,
    cartToken: '',
    email: customer.email,
    billing: { ...wc, email: customer.email },
    shipping: wc,
    landmark: address?.landmark ?? '',
    newsletter: false,
    lines: [
      {
        line: 1,
        id: variation.id,
        productId: product.id,
        name: product.name,
        slug: product.slug,
        colour: variation.colour[0]!.toUpperCase() + variation.colour.slice(1),
        quantity: 1,
        total,
        image: null,
      },
    ],
    coupons: [],
    totals: { subtotal: total, discount: 0, shipping: 0, total },
    paymentMethod: 'upi',
    razorpayOrderId: `order_Past${id}`,
    razorpayPaymentId: `pay_Past${id}`,
    dateCreated: '2026-11-02T10:00:00+00:00',
    cartHash: '',
  };
}

function freshState() {
  const stock = new Map<number, StockEntry>();
  for (const p of PRODUCTS) {
    if (p.variations.length) {
      for (const v of p.variations) stock.set(v.id, { stock: v.stock, backorders: v.backorders ?? false });
    } else {
      stock.set(p.id, { stock: p.stock ?? null, backorders: false });
    }
  }
  const customers = new Map<number, Customer>();
  const orders = new Map<number, Order>();
  let nextCustomerId = 201;
  let nextPastOrderId = 4001;
  for (const fixture of CUSTOMERS) {
    const customer = customerFrom(nextCustomerId++, fixture);
    customers.set(customer.id, customer);
    if (fixture.pastOrder) orders.set(nextPastOrderId, pastOrder(nextPastOrderId++, customer));
  }
  return {
    stock,
    /** Prices changed through /__test/price, by purchasable id. */
    prices: new Map<number, number>(),
    carts: new Map<string, Cart>(),
    orders,
    nextOrderId: 5001,
    nextLineId: 1,
    customers,
    nextCustomerId,
    /** Sign-in tokens ("<24 hex>.<64 hex>") to customer and expiry (ms). */
    sessions: new Map<string, { customerId: number; expires: number }>(),
    /** Each customer's own cart, by customer id: WooCommerce keeps it with the account. */
    customerCarts: new Map<number, string>(),
    /** Email confirmation links: selector -> customer, verifier and expiry (24 h, single use). */
    verifyTokens: new Map<string, { customerId: number; verifier: string; expires: number }>(),
    /** Password reset keys, by user_login (60 min, single use, as WordPress keeps them). */
    resetKeys: new Map<string, { key: string; expires: number }>(),
    emails: [] as Email[],
    /** Attempt counters, as prakriti_headless_bump() keeps them: count and the start of the window. */
    limits: new Map<string, { count: number; since: number }>(),
    calls: [] as Call[],
    failNext: [] as FailNext[],
  };
}

export const customerByEmail = (email: string): Customer | undefined =>
  [...state.customers.values()].find((c) => c.email.toLowerCase() === email.trim().toLowerCase());

export let state = freshState();

export function reset(): void {
  state = freshState();
}

export function purchasable(id: number): Purchasable | null {
  for (const product of PRODUCTS) {
    if (!product.variations.length && product.id === id) {
      return { id, product, variation: null, colour: null, sku: `E2E-${product.id}` };
    }
    const variation = product.variations.find((v) => v.id === id);
    if (variation) {
      return {
        id,
        product,
        variation,
        colour: variation.colour,
        sku: `E2E-${product.id}-${variation.colour.slice(0, 3).toUpperCase()}`,
      };
    }
  }
  return null;
}

export const purchasablesOf = (p: ProductFixture): Purchasable[] =>
  (p.variations.length ? p.variations.map((v) => v.id) : [p.id]).map((id) => purchasable(id)!);

export function stockOf(id: number): StockEntry {
  return state.stock.get(id) ?? { stock: null, backorders: false };
}

export const isInStock = (s: StockEntry) => s.stock === null || s.stock > 0 || s.backorders;

export function stockStatus(s: StockEntry): 'instock' | 'onbackorder' | 'outofstock' {
  if (s.stock === null || s.stock > 0) return 'instock';
  return s.backorders ? 'onbackorder' : 'outofstock';
}

/**
 * extensions.prakriti.variations[].low_stock_remaining, as prakriti-headless builds it (includes/catalog.php):
 *   $in_stock && null !== $qty && $qty <= wc_get_low_stock_amount( $variation ) ? $qty : null
 */
export function extensionLowStock(s: StockEntry): number | null {
  return isInStock(s) && s.stock !== null && s.stock <= LOW_STOCK_AMOUNT ? s.stock : null;
}

/**
 * The Store API's own low_stock_remaining, on cart lines and simple products (WooCommerce 11.3.0,
 * src/StoreApi/Schemas/V1/ProductSchema.php get_low_stock_remaining): any managed stock at or below the
 * threshold, floored at 0. It does not look at backorders, so a pre-order line at 0 stock reports 0.
 */
export function cartLowStock(s: StockEntry): number | null {
  return s.stock !== null && s.stock <= LOW_STOCK_AMOUNT ? Math.max(s.stock, 0) : null;
}

/**
 * A line's quantity_limits.maximum (WooCommerce 11.3.0, src/StoreApi/Utilities/QuantityLimits.php
 * adjust_product_quantity_limit): the stock left when stock is managed without backorders, else 9999; a
 * stock of 0 is dropped by its array_filter, so it falls back to 9999. prakriti-headless then caps it at 10
 * (includes/cart.php, woocommerce_store_api_product_quantity_maximum).
 */
export function maxQuantity(s: StockEntry): number {
  const stockLimit = s.stock !== null && !s.backorders && s.stock > 0 ? s.stock : 9999;
  return Math.min(stockLimit, 10);
}

/** WooCommerce's name for a cart item in its messages: "Bag - Colour" for a colour, else the bag. */
export function itemName(id: number): string {
  const item = purchasable(id);
  if (!item) return '';
  return item.colour
    ? `${item.product.name} - ${item.colour[0]!.toUpperCase()}${item.colour.slice(1)}`
    : item.product.name;
}

export function priceOf(id: number): number {
  const override = state.prices.get(id);
  if (override !== undefined) return override;
  const p = purchasable(id);
  if (!p) throw new Error(`Unknown purchasable ${id}`);
  return p.product.price * 100;
}

/**
 * Counts one attempt and returns the count before it, like prakriti_headless_bump(): the window starts at
 * the first attempt. With a limit of N, N attempts pass and the next is refused.
 */
export function bump(key: string, windowMs: number): number {
  const now = Date.now();
  const entry = state.limits.get(key);
  const current = entry && entry.since + windowMs > now ? entry : { count: 0, since: now };
  const before = current.count;
  state.limits.set(key, { count: before + 1, since: current.since });
  return before;
}

/** Sets a counter straight to its limit (POST /__test/rate-limit). */
export function exhaust(key: string, max: number): void {
  state.limits.set(key, { count: max, since: Date.now() });
}
