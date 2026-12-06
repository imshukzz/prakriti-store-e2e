/**
 * JSON the fake WordPress sends, in the shapes the storefront's zod schemas read:
 *   products, categories, collection data: storefront/src/lib/catalog/store-api.ts
 *   reviews:                               storefront/src/lib/reviews/view.ts (+ product_name for home)
 *   cart:                                  storefront/src/lib/cart/store-cart.ts
 *   orders:                                storefront/src/lib/checkout/order.ts
 * Fields the storefront does not read are kept where WooCommerce sends them, so the replies look real.
 */
import { MOCK_URL } from '../support/env.ts';
import { rupees } from '../support/money.ts';
import {
  CATEGORIES,
  COLOURS,
  LISTED_PRODUCTS,
  MATERIALS,
  PRODUCTS,
  TAGS,
  type ColourSlug,
  type ProductFixture,
} from './fixtures/catalogue.ts';
import { COUPONS, type CouponFixture } from './fixtures/coupons.ts';
import { INDIA_STATES } from './fixtures/states.ts';
import {
  cartLowStock,
  extensionLowStock,
  isInStock,
  maxQuantity,
  priceOf,
  purchasable,
  purchasablesOf,
  stockOf,
  stockStatus,
  type Cart,
  type Order,
} from './state.ts';

export const CURRENCY = {
  currency_code: 'INR',
  currency_symbol: '₹',
  currency_minor_unit: 2,
  currency_decimal_separator: '.',
  currency_thousand_separator: ',',
  currency_prefix: '₹',
  currency_suffix: '',
};

const s = (n: number) => String(n);

export const imageUrl = (colour: ColourSlug) => `${MOCK_URL}/wp-content/uploads/e2e/${colour}.jpg`;

function imageJson(colour: ColourSlug, alt: string) {
  const src = imageUrl(colour);
  return { id: 7000 + COLOURS[colour].id, src, thumbnail: src, srcset: '', sizes: '', name: colour, alt };
}

const productColours = (p: ProductFixture) => p.variations.map((v) => v.colour);
const mainColour = (p: ProductFixture): ColourSlug => p.variations[0]?.colour ?? 'natural';
const categoryOf = (p: ProductFixture) => CATEGORIES.find((c) => c.slug === p.category)!;

export function productStockStatus(p: ProductFixture): 'instock' | 'onbackorder' | 'outofstock' {
  const statuses = purchasablesOf(p).map((x) => stockStatus(stockOf(x.id)));
  if (statuses.includes('instock')) return 'instock';
  return statuses.includes('onbackorder') ? 'onbackorder' : 'outofstock';
}

export function productPrice(p: ProductFixture): number {
  return Math.min(...purchasablesOf(p).map((x) => priceOf(x.id)));
}

export function productRating(p: ProductFixture) {
  const reviews = p.reviews ?? [];
  const counts = [0, 0, 0, 0, 0];
  for (const r of reviews) counts[r.rating - 1]! += 1;
  const average = reviews.length ? reviews.reduce((n, r) => n + r.rating, 0) / reviews.length : 0;
  return { average, count: reviews.length, counts };
}

const COMPOSITION: Record<keyof typeof MATERIALS, string> = {
  'cotton-and-leather': 'Mostly cotton, with genuine leather details.',
};

export function productJson(p: ProductFixture) {
  const items = purchasablesOf(p);
  const price = productPrice(p);
  const regular = p.regularPrice ? p.regularPrice * 100 : price;
  const onSale = regular > price;
  const status = productStockStatus(p);
  const simple = !p.variations.length;
  const simpleStock = stockOf(p.id);
  const rating = productRating(p);
  const material = MATERIALS[p.material];
  const category = categoryOf(p);
  const colours = [...new Set(productColours(p))]
    .map((c) => COLOURS[c])
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    parent: 0,
    type: simple ? 'simple' : 'variable',
    variation: '',
    permalink: `${MOCK_URL}/product/${p.slug}/`,
    sku: `E2E-${p.id}`,
    short_description: `<p>${p.summary}</p>`,
    description: `<p>${p.summary}</p>`,
    on_sale: onSale,
    prices: {
      price: s(price),
      regular_price: s(regular),
      sale_price: s(price),
      price_range: null,
      ...CURRENCY,
    },
    price_html: '',
    average_rating: rating.average.toFixed(2),
    review_count: rating.count,
    images: [imageJson(mainColour(p), p.name)],
    categories: [{ id: category.id, name: category.name, slug: category.slug, link: '' }],
    tags: (p.tags ?? []).map((t) => ({ ...TAGS[t], link: '' })),
    attributes: simple
      ? []
      : [
          {
            id: 1,
            name: 'Colour',
            taxonomy: 'pa_colour',
            has_variations: true,
            terms: colours.map((c) => ({ id: c.id, name: c.name, slug: c.slug, default: false })),
          },
        ],
    variations: simple
      ? []
      : p.variations.map((v) => ({ id: v.id, attributes: [{ name: 'Colour', value: v.colour }] })),
    has_options: !simple,
    is_purchasable: true,
    is_in_stock: status !== 'outofstock',
    is_on_backorder: status === 'onbackorder',
    low_stock_remaining: simple ? cartLowStock(simpleStock) : null,
    stock_availability: {
      text:
        status === 'outofstock' ? 'Out of stock' : status === 'onbackorder' ? 'Available on backorder' : '',
      class:
        status === 'outofstock'
          ? 'out-of-stock'
          : status === 'onbackorder'
            ? 'available-on-backorder'
            : 'in-stock',
    },
    sold_individually: false,
    extensions: {
      prakriti: {
        highlights: [
          'Cotton with genuine leather details',
          'Crafted by hand in the Himalayas',
          'Arrives in a Prakriti box',
        ],
        specs: [
          { label: 'Size', value: p.size },
          { label: 'Capacity', value: p.capacity },
          { label: 'Material', value: material.name },
        ],
        composition: COMPOSITION[p.material],
        care: ['Spot clean with a damp cloth.', 'Dry flat, out of direct sun.'],
        colours,
        default_colour: simple ? '' : (items.find((x) => isInStock(stockOf(x.id)))?.colour ?? mainColour(p)),
        material,
        variations: simple
          ? []
          : items.map((x) => {
              const stock = stockOf(x.id);
              const inStock = isInStock(stock);
              return {
                id: x.id,
                sku: x.sku,
                colour: x.colour!,
                colour_name: COLOURS[x.colour!].name,
                in_stock: inStock,
                stock_status: stockStatus(stock),
                low_stock_remaining: extensionLowStock(stock),
                restock_note: inStock ? '' : (x.variation?.restockNote ?? ''),
                images: [
                  {
                    ...imageJson(x.colour!, `${p.name} in ${COLOURS[x.colour!].name}`),
                    width: 800,
                    height: 1000,
                    caption: '',
                  },
                ],
              };
            }),
        related: LISTED_PRODUCTS.filter((o) => o.category === p.category && o.id !== p.id)
          .slice(0, 4)
          .map((o) => o.id),
        demo: false,
        rating_counts: rating.counts,
      },
    },
  };
}

export function categoryJson(c: (typeof CATEGORIES)[number]) {
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    parent: 0,
    description: c.description,
    image: c.image ? imageJson(c.image, c.name) : null,
    review_count: 0,
    permalink: `${MOCK_URL}/product-category/${c.slug}/`,
    count: LISTED_PRODUCTS.filter((p) => p.category === c.slug).length,
  };
}

export function reviewsJson(productId: number | null) {
  return PRODUCTS.filter((p) => productId === null || p.id === productId)
    .flatMap((p) => (p.reviews ?? []).map((r) => ({ p, r })))
    .sort((a, b) => b.r.date.localeCompare(a.r.date))
    .map(({ p, r }) => ({
      id: r.id,
      date_created: r.date,
      formatted_date_created: r.date.slice(0, 10),
      date_created_gmt: r.date,
      product_id: p.id,
      product_name: p.name,
      product_permalink: `${MOCK_URL}/product/${p.slug}/`,
      reviewer: r.reviewer,
      review: `<p>${r.review}</p>`,
      rating: r.rating,
      verified: true,
      prakriti: { headline: r.headline, helpful: r.helpful ?? 0 },
    }));
}

/* ---------- Cart ---------- */

export const findCoupon = (code: string): CouponFixture | undefined =>
  COUPONS.find((c) => c.code === code.trim().toLowerCase());

export function itemsTotal(cart: Cart): number {
  return cart.lines.reduce((n, l) => n + priceOf(l.id) * l.quantity, 0);
}

/** Each applied coupon's discount, in order, never more than what is left to pay. */
export function couponDiscounts(cart: Cart): { code: string; discount: number }[] {
  const items = itemsTotal(cart);
  let left = items;
  return cart.coupons.map((code) => {
    const c = findCoupon(code);
    const wanted = !c ? 0 : c.type === 'percent' ? Math.round((items * c.amount) / 100) : c.amount;
    const discount = Math.min(wanted, left);
    left -= discount;
    return { code, discount };
  });
}

/** The coupon error prakriti-headless words (includes/cart.php), or null when the code can be used. */
export function couponError(code: string, cart: Cart): string | null {
  const c = findCoupon(code);
  if (!c) return 'We could not find that code. Check the spelling and try again.';
  if (c.expires && Date.parse(c.expires) < Date.now()) return 'This code has expired.';
  const subtotal = itemsTotal(cart);
  if (c.minimumAmount && subtotal < c.minimumAmount) {
    return `This code needs a subtotal of ${rupees(c.minimumAmount)} or more. Add ${rupees(c.minimumAmount - subtotal)} to use it.`;
  }
  return null;
}

export function cartTotals(cart: Cart) {
  const items = itemsTotal(cart);
  const discounts = couponDiscounts(cart);
  const discount = discounts.reduce((n, d) => n + d.discount, 0);
  return { items, discounts, discount, shipping: 0, total: items - discount };
}

export function cartJson(cart: Cart) {
  const totals = cartTotals(cart);
  let discountLeft = totals.discount;
  const items = cart.lines.map((line, i) => {
    const item = purchasable(line.id)!;
    const stock = stockOf(line.id);
    const price = priceOf(line.id);
    const subtotal = price * line.quantity;
    const share =
      i === cart.lines.length - 1
        ? discountLeft
        : Math.round((totals.discount * subtotal) / (totals.items || 1));
    discountLeft -= share;
    const colour = item.colour ? COLOURS[item.colour] : null;
    return {
      key: line.key,
      id: line.id,
      type: item.variation ? 'variation' : 'simple',
      quantity: line.quantity,
      quantity_limits: { minimum: 1, maximum: maxQuantity(stock), multiple_of: 1, editable: true },
      name: item.product.name,
      short_description: `<p>${item.product.summary}</p>`,
      description: '',
      sku: item.sku,
      low_stock_remaining: cartLowStock(stock),
      backorders_allowed: stock.backorders,
      show_backorder_badge: stock.backorders && (stock.stock ?? 1) < line.quantity,
      sold_individually: false,
      permalink: `${MOCK_URL}/product/${item.product.slug}/`,
      images: [imageJson(item.colour ?? mainColour(item.product), item.product.name)],
      variation: colour
        ? [{ raw_attribute: 'attribute_pa_colour', attribute: 'Colour', value: colour.name }]
        : [],
      item_data: [],
      prices: {
        price: s(price),
        regular_price: s(price),
        sale_price: s(price),
        price_range: null,
        ...CURRENCY,
      },
      totals: {
        line_subtotal: s(subtotal),
        line_subtotal_tax: '0',
        line_total: s(subtotal - share),
        line_total_tax: '0',
        ...CURRENCY,
      },
      catalog_visibility: item.product.visibility === 'hidden' ? 'hidden' : 'visible',
      extensions: {
        prakriti: {
          product_id: item.product.id,
          product_slug: item.product.slug,
          colour: item.colour ?? '',
          colour_name: colour?.name ?? '',
          sku: item.sku,
          in_stock: isInStock(stock),
          added_price: s(line.addedPrice),
          current_price: s(price),
          chosen_quantity: line.chosenQuantity,
        },
      },
    };
  });

  return {
    items,
    coupons: totals.discounts.map((d) => ({
      code: d.code,
      discount_type: findCoupon(d.code)?.type ?? 'fixed_cart',
      totals: { total_discount: s(d.discount), total_discount_tax: '0', ...CURRENCY },
    })),
    fees: [],
    totals: {
      total_items: s(totals.items),
      total_items_tax: '0',
      total_fees: '0',
      total_fees_tax: '0',
      total_discount: s(totals.discount),
      total_discount_tax: '0',
      total_shipping: '0',
      total_shipping_tax: '0',
      total_price: s(totals.total),
      total_tax: '0',
      tax_lines: [],
      ...CURRENCY,
    },
    shipping_address: {},
    billing_address: {},
    needs_payment: cart.lines.length > 0,
    needs_shipping: cart.lines.length > 0,
    payment_requirements: ['products'],
    has_calculated_shipping: true,
    shipping_rates: [],
    items_count: cart.lines.reduce((n, l) => n + l.quantity, 0),
    items_weight: 0,
    cross_sells: [],
    errors: [],
    payment_methods: ['prakriti_razorpay'],
    extensions: {
      prakriti: {
        coupons: cart.coupons.map((code) => ({ code, description: findCoupon(code)?.description ?? '' })),
      },
    },
  };
}

/* ---------- Orders ---------- */

/** prakriti-headless's order view (includes/checkout.php prakriti_headless_order_view). */
export function orderJson(order: Order, withReturns = false) {
  return {
    id: order.id,
    number: String(order.id),
    status: order.status,
    tracking: null,
    paid: ['processing', 'completed', 'on-hold'].includes(order.status),
    needs_payment: order.status === 'pending' || order.status === 'failed',
    date_created: order.dateCreated,
    email: order.email,
    address: {
      name: `${order.shipping.first_name} ${order.shipping.last_name}`.trim(),
      address_1: order.shipping.address_1,
      address_2: order.shipping.address_2,
      landmark: order.landmark,
      city: order.shipping.city,
      state: INDIA_STATES[order.shipping.state] ?? order.shipping.state,
      postcode: order.shipping.postcode,
      phone: order.billing.phone,
    },
    items: order.lines.map((l) => ({
      line: l.line,
      name: l.name,
      slug: l.slug,
      colour: l.colour,
      quantity: l.quantity,
      total: s(l.total),
      image: l.image,
    })),
    coupons: order.coupons,
    totals: {
      subtotal: s(order.totals.subtotal),
      discount: s(order.totals.discount),
      shipping: s(order.totals.shipping),
      total: s(order.totals.total),
    },
    currency: {
      currency_code: CURRENCY.currency_code,
      currency_minor_unit: CURRENCY.currency_minor_unit,
      currency_decimal_separator: CURRENCY.currency_decimal_separator,
      currency_thousand_separator: CURRENCY.currency_thousand_separator,
      currency_prefix: CURRENCY.currency_prefix,
      currency_suffix: CURRENCY.currency_suffix,
    },
    payment: { method: order.paymentMethod },
    ...(withReturns ? { returns: { available: false, until: null, open: null } } : {}),
  };
}
