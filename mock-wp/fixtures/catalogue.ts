/**
 * The fake shop's catalogue. Tests import names, prices and stock from here, so a number lives in one place.
 *
 * Prices are whole rupees here and paise everywhere in the API, as WooCommerce sends them. Stock is per
 * colour (variation). `stock: null` means WooCommerce does not manage stock for it.
 */

/**
 * prakriti-headless defers to wc_get_low_stock_amount(): the product's own amount, then its parent's, then
 * the shop option woocommerce_notify_low_stock_amount, whose default is 2 (WooCommerce 11.3.0,
 * includes/wc-stock-functions.php). No fixture sets its own amount, so the default applies.
 */
export const LOW_STOCK_AMOUNT = 2;

export const COLOURS = {
  olive: { id: 301, slug: 'olive', name: 'Olive', hex: '#6B7340' },
  forest: { id: 302, slug: 'forest', name: 'Forest', hex: '#2F4A35' },
  sand: { id: 303, slug: 'sand', name: 'Sand', hex: '#D8C3A0' },
  natural: { id: 304, slug: 'natural', name: 'Natural', hex: '#EDE3CF' },
  walnut: { id: 305, slug: 'walnut', name: 'Walnut', hex: '#5C4033' },
  slate: { id: 306, slug: 'slate', name: 'Slate', hex: '#5E6B73' },
  ecru: { id: 307, slug: 'ecru', name: 'Ecru', hex: '#E6DCC3' },
  tobacco: { id: 308, slug: 'tobacco', name: 'Tobacco', hex: '#7A4E2D' },
  indigo: { id: 309, slug: 'indigo', name: 'Indigo', hex: '#2E3A6B' },
} as const;
export type ColourSlug = keyof typeof COLOURS;

/** Every Prakriti bag is mostly cotton with genuine leather details: one material, as in the real store. */
export const MATERIALS = {
  'cotton-and-leather': { id: 401, slug: 'cotton-and-leather', name: 'Cotton and leather' },
} as const;
export type MaterialSlug = keyof typeof MATERIALS;

/** WooCommerce always has "Uncategorized"; the storefront hides it. */
export const CATEGORIES = [
  { id: 15, slug: 'uncategorized', name: 'Uncategorized', description: '', image: null },
  {
    id: 21,
    slug: 'totes',
    name: 'Totes',
    description: '<p>Open, roomy totes for the market, the office and everything between.</p>',
    image: 'forest',
  },
  {
    id: 22,
    slug: 'shoulder',
    name: 'Shoulder bags',
    description: '<p>Bags that sit close, with straps you can wear all day.</p>',
    image: 'tobacco',
  },
  {
    id: 23,
    slug: 'travel',
    name: 'Travel',
    description: '<p>Duffels, rucksacks and pouches for longer trips.</p>',
    image: 'slate',
  },
] as const satisfies readonly {
  id: number;
  slug: string;
  name: string;
  description: string;
  image: ColourSlug | null;
}[];
export type CategorySlug = (typeof CATEGORIES)[number]['slug'];

export const TAGS = {
  new: { id: 31, slug: 'new', name: 'New' },
  bestseller: { id: 32, slug: 'bestseller', name: 'Bestseller' },
} as const;

export type VariationFixture = {
  id: number;
  colour: ColourSlug;
  stock: number | null;
  backorders?: boolean;
  restockNote?: string;
};

export type ReviewFixture = {
  id: number;
  rating: 1 | 2 | 3 | 4 | 5;
  reviewer: string;
  headline: string;
  review: string;
  date: string;
  helpful?: number;
};

export type ProductFixture = {
  id: number;
  slug: string;
  name: string;
  category: Exclude<CategorySlug, 'uncategorized'>;
  material: MaterialSlug;
  /** Rupees. The price shoppers pay. */
  price: number;
  /** Rupees. Set only when the bag is on sale. */
  regularPrice?: number;
  visibility: 'visible' | 'hidden';
  tags?: (keyof typeof TAGS)[];
  menuOrder: number;
  dateCreated: string;
  totalSales: number;
  summary: string;
  size: string;
  capacity: string;
  /** Colours. Empty for a simple product (one option, no colour picker). */
  variations: VariationFixture[];
  /** Simple products only. */
  stock?: number | null;
  reviews?: ReviewFixture[];
};

const v = (id: number, colour: ColourSlug, stock: number | null, extra: Partial<VariationFixture> = {}) => ({
  id,
  colour,
  stock,
  ...extra,
});

export const PRODUCTS: ProductFixture[] = [
  {
    id: 101,
    slug: 'forest-weave-tote',
    name: 'Forest Weave Tote',
    category: 'totes',
    material: 'cotton-and-leather',
    price: 2499,
    visibility: 'visible',
    tags: ['bestseller'],
    menuOrder: 1,
    dateCreated: '2026-06-02T09:00:00',
    totalSales: 140,
    summary: 'A deep everyday tote in thick cotton canvas, with an inside pocket for keys.',
    size: '40 x 36 x 12 cm',
    capacity: '16 litres',
    variations: [
      v(1011, 'forest', 20),
      v(1012, 'olive', 12),
      v(1013, 'sand', 0, { restockNote: 'Back in January.' }),
    ],
    reviews: [
      {
        id: 9001,
        rating: 5,
        reviewer: 'Meera K.',
        headline: 'Carries my whole day',
        review: 'Laptop, lunch and a water bottle all fit. The handles are soft on the shoulder.',
        date: '2026-10-02T08:30:00',
        helpful: 3,
      },
      {
        id: 9002,
        rating: 4,
        reviewer: 'Arjun P.',
        headline: 'Sturdy and simple',
        review: 'Good thick fabric. I would like one more inside pocket.',
        date: '2026-09-14T11:00:00',
      },
    ],
  },
  {
    id: 102,
    slug: 'market-cotton-tote',
    name: 'Market Cotton Tote',
    category: 'totes',
    material: 'cotton-and-leather',
    price: 1899,
    regularPrice: 2299,
    visibility: 'visible',
    menuOrder: 2,
    dateCreated: '2026-05-10T09:00:00',
    totalSales: 95,
    summary: 'A light cotton tote that folds flat into its own pocket.',
    size: '38 x 40 x 10 cm',
    capacity: '14 litres',
    variations: [v(1021, 'natural', 15), v(1022, 'indigo', 9)],
  },
  {
    id: 103,
    slug: 'everyday-weave-tote',
    name: 'Everyday Weave Tote',
    category: 'totes',
    material: 'cotton-and-leather',
    price: 2799,
    visibility: 'visible',
    tags: ['new'],
    menuOrder: 3,
    dateCreated: '2026-11-20T09:00:00',
    totalSales: 12,
    summary: 'Our newest tote, with a zip top and a padded base.',
    size: '42 x 34 x 14 cm',
    capacity: '18 litres',
    // Olive is the low-stock colour: at the threshold (2), so "Only 2 left".
    variations: [v(1031, 'olive', 2), v(1032, 'ecru', 10)],
  },
  {
    id: 104,
    slug: 'big-haul-tote',
    name: 'Big Haul Tote',
    category: 'totes',
    material: 'cotton-and-leather',
    price: 3299,
    visibility: 'visible',
    menuOrder: 4,
    dateCreated: '2026-04-01T09:00:00',
    totalSales: 60,
    summary: 'An oversized tote for the weekly shop or a day at the beach.',
    size: '50 x 40 x 18 cm',
    capacity: '30 litres',
    variations: [v(1041, 'slate', 0, { backorders: true }), v(1042, 'sand', 8)],
  },
  {
    id: 105,
    slug: 'pocket-tote',
    name: 'Pocket Tote',
    category: 'totes',
    material: 'cotton-and-leather',
    price: 1499,
    visibility: 'visible',
    menuOrder: 5,
    dateCreated: '2026-03-15T09:00:00',
    totalSales: 200,
    summary: 'A small tote for a book, a phone and a scarf.',
    size: '30 x 32 x 8 cm',
    capacity: '8 litres',
    variations: [v(1051, 'walnut', 0), v(1052, 'natural', 0)],
  },
  {
    id: 106,
    slug: 'trail-crossbody',
    name: 'Trail Crossbody',
    category: 'shoulder',
    material: 'cotton-and-leather',
    price: 2299,
    visibility: 'visible',
    menuOrder: 6,
    dateCreated: '2026-07-11T09:00:00',
    totalSales: 80,
    summary: 'A crossbody bag with an adjustable strap and two front pockets.',
    size: '24 x 18 x 7 cm',
    capacity: '3 litres',
    variations: [v(1061, 'olive', 7), v(1062, 'tobacco', 6)],
    reviews: [
      {
        id: 9003,
        rating: 5,
        reviewer: 'Kavya R.',
        headline: 'Perfect for travel days',
        review: 'Passport, phone and wallet sit flat. The strap stays put.',
        date: '2026-10-20T10:00:00',
      },
    ],
  },
  {
    id: 107,
    slug: 'himal-shoulder-bag',
    name: 'Himal Shoulder Bag',
    category: 'shoulder',
    material: 'cotton-and-leather',
    price: 3499,
    visibility: 'visible',
    menuOrder: 7,
    dateCreated: '2026-08-05T09:00:00',
    totalSales: 45,
    summary: 'A soft shoulder bag that fits a small laptop.',
    size: '36 x 28 x 10 cm',
    capacity: '10 litres',
    variations: [v(1071, 'forest', 9), v(1072, 'natural', 11)],
  },
  {
    id: 108,
    slug: 'half-moon-bag',
    name: 'Half-moon Bag',
    category: 'shoulder',
    material: 'cotton-and-leather',
    price: 3799,
    visibility: 'visible',
    menuOrder: 8,
    dateCreated: '2026-09-01T09:00:00',
    totalSales: 30,
    summary: 'A curved shoulder bag with a magnetic clasp.',
    size: '32 x 22 x 9 cm',
    capacity: '6 litres',
    // The first colour is sold out, so the page must open on the second (the first in stock).
    variations: [v(1081, 'walnut', 0), v(1082, 'sand', 14)],
  },
  {
    id: 109,
    slug: 'mini-sling',
    name: 'Mini Sling',
    category: 'shoulder',
    material: 'cotton-and-leather',
    price: 1999,
    visibility: 'visible',
    menuOrder: 9,
    dateCreated: '2026-02-20T09:00:00',
    totalSales: 110,
    summary: 'A small sling for the essentials.',
    size: '20 x 14 x 5 cm',
    capacity: '1.5 litres',
    variations: [v(1091, 'slate', 12), v(1092, 'ecru', 12)],
  },
  {
    id: 110,
    slug: 'canvas-satchel',
    name: 'Canvas Satchel',
    category: 'shoulder',
    material: 'cotton-and-leather',
    price: 4299,
    visibility: 'visible',
    menuOrder: 10,
    dateCreated: '2026-01-12T09:00:00',
    totalSales: 25,
    summary: 'A structured satchel with a flap and two buckles.',
    size: '38 x 29 x 11 cm',
    capacity: '12 litres',
    variations: [v(1101, 'tobacco', 8), v(1102, 'natural', 8)],
  },
  {
    id: 111,
    slug: 'weekender-duffel',
    name: 'Weekender Duffel',
    category: 'travel',
    material: 'cotton-and-leather',
    price: 5499,
    visibility: 'visible',
    menuOrder: 11,
    dateCreated: '2026-06-20T09:00:00',
    totalSales: 40,
    summary: 'A two-night duffel with a shoe pocket and a shoulder strap.',
    size: '55 x 30 x 28 cm',
    capacity: '42 litres',
    variations: [v(1111, 'olive', 6), v(1112, 'slate', 9)],
    reviews: [
      {
        id: 9004,
        rating: 5,
        reviewer: 'Nikhil S.',
        headline: 'Fits a long weekend',
        review: 'Three days of clothes and shoes, with room left over.',
        date: '2026-11-02T09:00:00',
      },
      {
        id: 9005,
        rating: 4,
        reviewer: 'Priya M.',
        headline: 'Good, a little heavy',
        review: 'Very strong bag. It weighs more than I expected when empty.',
        date: '2026-10-25T09:00:00',
      },
      {
        id: 9006,
        rating: 3,
        reviewer: 'Rohan D.',
        headline: 'Strap could be wider',
        review: 'The bag is great but the strap digs in when it is full.',
        date: '2026-10-01T09:00:00',
      },
    ],
  },
  {
    id: 112,
    slug: 'himal-rucksack',
    name: 'Himal Rucksack',
    category: 'travel',
    material: 'cotton-and-leather',
    price: 4699,
    visibility: 'visible',
    menuOrder: 12,
    dateCreated: '2026-07-30T09:00:00',
    totalSales: 55,
    summary: 'A roll-top rucksack with a padded back.',
    size: '48 x 30 x 15 cm',
    capacity: '22 litres',
    variations: [v(1121, 'forest', 10), v(1122, 'sand', 10)],
  },
  {
    id: 113,
    slug: 'laptop-sleeve-bag',
    name: 'Laptop Sleeve Bag',
    category: 'travel',
    material: 'cotton-and-leather',
    price: 3199,
    visibility: 'visible',
    menuOrder: 13,
    dateCreated: '2026-05-25T09:00:00',
    totalSales: 70,
    summary: 'A slim bag for a 14-inch laptop and its charger.',
    size: '38 x 27 x 4 cm',
    capacity: '4 litres',
    // Slate's stock is not managed, so paying for it never changes what other tests see. The payment tests
    // buy it: a paid order takes stock, and they run in parallel with everything else.
    variations: [v(1131, 'slate', null), v(1132, 'walnut', 15)],
  },
  {
    id: 114,
    slug: 'packing-pouch-set',
    name: 'Packing Pouch Set',
    category: 'travel',
    material: 'cotton-and-leather',
    price: 1299,
    visibility: 'visible',
    menuOrder: 14,
    dateCreated: '2026-03-01T09:00:00',
    totalSales: 150,
    summary: 'Three cotton pouches in three sizes, one colour.',
    size: '30 x 20, 24 x 16 and 18 x 12 cm',
    capacity: '6 litres in all',
    variations: [],
    stock: 30,
  },
  {
    id: 115,
    slug: 'studio-reserve-tote',
    name: 'Studio Reserve Tote',
    category: 'totes',
    material: 'cotton-and-leather',
    price: 2199,
    visibility: 'hidden',
    menuOrder: 15,
    dateCreated: '2026-11-25T09:00:00',
    totalSales: 0,
    summary: 'Kept back by the studio, reachable only by its link.',
    size: '40 x 36 x 12 cm',
    capacity: '16 litres',
    variations: [v(1151, 'natural', 20)],
  },
];

export const LISTED_PRODUCTS = PRODUCTS.filter((p) => p.visibility === 'visible');

export function productBySlug(slug: string): ProductFixture {
  const p = PRODUCTS.find((x) => x.slug === slug);
  if (!p) throw new Error(`No fixture product with slug ${slug}`);
  return p;
}

export const colourName = (slug: ColourSlug) => COLOURS[slug].name;
