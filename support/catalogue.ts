/**
 * Questions about the fixture catalogue, so tests work out what the shop should show instead of repeating
 * numbers that would go stale when a fixture changes.
 */
import {
  COLOURS,
  LISTED_PRODUCTS,
  productBySlug,
  type ColourSlug,
  type ProductFixture,
} from '../mock-wp/fixtures/catalogue.ts';

export { COLOURS, LISTED_PRODUCTS, productBySlug };

/** Featured order is WooCommerce's menu order. */
export const featured = (list: ProductFixture[] = LISTED_PRODUCTS) =>
  [...list].sort((a, b) => a.menuOrder - b.menuOrder);

export const names = (list: ProductFixture[]) => list.map((p) => p.name);

/** Price buckets as the storefront defines them (src/lib/catalog/filters.ts PRICE_BUCKETS), in rupees. */
export const PRICE_BUCKETS = [
  { id: 'under-3000', label: 'Under ₹3,000', test: (r: number) => r <= 2999.99 },
  { id: '3000-4000', label: '₹3,000 to ₹4,000', test: (r: number) => r >= 3000 && r <= 4000 },
  { id: 'over-4000', label: 'Over ₹4,000', test: (r: number) => r > 4000 },
] as const;

export const withColour = (...colours: ColourSlug[]) =>
  LISTED_PRODUCTS.filter((p) => p.variations.some((v) => colours.includes(v.colour)));

/** Bags with at least one colour that can be bought (in stock or on backorder). */
export const available = (p: ProductFixture) =>
  p.variations.length
    ? p.variations.some((v) => v.stock === null || v.stock > 0 || v.backorders)
    : p.stock === null || (p.stock ?? 0) > 0;

export const byPrice = (dir: 'asc' | 'desc') =>
  [...LISTED_PRODUCTS].sort((a, b) => (dir === 'asc' ? a.price - b.price : b.price - a.price));

/** A colour (variation) of a bag, by colour slug. */
export function variation(slug: string, colour: ColourSlug) {
  const v = productBySlug(slug).variations.find((x) => x.colour === colour);
  if (!v) throw new Error(`${slug} has no ${colour}`);
  return { ...v, name: COLOURS[colour].name };
}
