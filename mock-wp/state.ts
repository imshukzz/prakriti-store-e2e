/**
 * Everything the fake WordPress remembers, in memory. `reset()` puts it back to the fixtures.
 * Amounts are paise (WooCommerce's minor units) throughout.
 */
import {
  LOW_STOCK_AMOUNT,
  PRODUCTS,
  type ColourSlug,
  type ProductFixture,
  type VariationFixture,
} from './fixtures/catalogue.ts';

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

function freshState() {
  const stock = new Map<number, StockEntry>();
  for (const p of PRODUCTS) {
    if (p.variations.length) {
      for (const v of p.variations) stock.set(v.id, { stock: v.stock, backorders: v.backorders ?? false });
    } else {
      stock.set(p.id, { stock: p.stock ?? null, backorders: false });
    }
  }
  return {
    stock,
    /** Prices changed through /__test/price, by purchasable id. */
    prices: new Map<number, number>(),
    carts: new Map<string, Cart>(),
    orders: new Map<number, Order>(),
    nextOrderId: 5001,
    nextLineId: 1,
    /** Attempt counters, as prakriti_headless_bump() keeps them: count and the start of the window. */
    limits: new Map<string, { count: number; since: number }>(),
    calls: [] as Call[],
    failNext: [] as FailNext[],
  };
}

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
