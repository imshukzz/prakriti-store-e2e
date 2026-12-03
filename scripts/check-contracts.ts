/**
 * Contract check: asks the running mock for every reply shape the storefront reads and parses each one with
 * the storefront's own zod schemas (imported from STOREFRONT_DIR), then runs the storefront's mapping
 * functions over them. If the storefront changes a schema, this fails before any browser test does.
 *
 *   npm run check:contracts    (starts the mock itself if it is not running)
 *
 * The schemas use the storefront's "@/..." import alias, so this file re-runs itself under tsx with the
 * storefront's tsconfig.json. Schemas that live in server-only modules (Razorpay session, placed order,
 * India states) cannot be imported outside Next; those replies are checked by hand, rule for rule.
 */
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BFF_SECRET, MOCK_DIRECT_URL, STOREFRONT_DIR } from '../support/env.ts';

if (process.env.CONTRACTS_CHILD !== '1') {
  const healthy = () =>
    fetch(`${MOCK_DIRECT_URL}/__test/health`).then(
      (r) => r.ok,
      () => false,
    );
  const mock = (await healthy())
    ? null
    : spawn(process.execPath, ['--import', 'tsx', join(import.meta.dirname, '..', 'mock-wp', 'server.ts')], {
        stdio: 'ignore',
      });
  for (let i = 0; mock && !(await healthy()); i++) {
    if (i > 60) throw new Error('The mock did not start within 15 s');
    await delay(250);
  }
  const result = spawnSync(process.execPath, ['--import', 'tsx', import.meta.filename], {
    stdio: 'inherit',
    env: { ...process.env, CONTRACTS_CHILD: '1', TSX_TSCONFIG_PATH: join(STOREFRONT_DIR, 'tsconfig.json') },
  });
  mock?.kill();
  process.exit(result.status ?? 1);
}

type Schema = { parse: (v: unknown) => unknown };
type Module = Record<string, Schema & ((v: unknown) => unknown)>;
const load = async (path: string) =>
  (await import(pathToFileURL(join(STOREFRONT_DIR, 'src', path)).href)) as Module;

const storeApi = await load('lib/catalog/store-api.ts');
const storeCart = await load('lib/cart/store-cart.ts');
const order = await load('lib/checkout/order.ts');
const reviews = await load('lib/reviews/view.ts');
const settings = await load('lib/content/settings-schema.ts');
const faq = await load('lib/content/faq.ts');
const catalogMap = await load('lib/catalog/map.ts');
const cartMap = await load('lib/cart/map.ts');
const account = await load('lib/account/view.ts');
const wishlist = await load('lib/wishlist/schemas.ts');
const reviewForm = await load('lib/reviews/form.ts');

let failures = 0;
async function check(name: string, run: () => Promise<void>) {
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (error) {
    failures++;
    console.log(`FAIL  ${name}\n${error instanceof Error ? error.message : String(error)}\n`);
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

let cartToken = '';
let bearer = '';
async function wp(path: string, init: { method?: string; body?: unknown } = {}): Promise<unknown> {
  const res = await fetch(`${MOCK_DIRECT_URL}/wp-json${path}`, {
    method: init.method ?? 'GET',
    headers: {
      'X-Prakriti-BFF': BFF_SECRET,
      ...(cartToken ? { 'Cart-Token': cartToken } : {}),
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  cartToken = res.headers.get('cart-token') ?? cartToken;
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path}: HTTP ${res.status} ${await res.text()}`);
  return res.json();
}

const STORE = '/wc/store/v1';
const PLUGIN = '/prakriti/v1';

await check('product list (catalogue, with mapping)', async () => {
  const list = storeApi.storeProductListSchema!.parse(
    await wp(`${STORE}/products?catalog_visibility=catalog&per_page=100&orderby=menu_order&order=asc`),
  ) as unknown[];
  assert(list.length === 14, `expected 14 listed products, got ${list.length}`);
  for (const p of list) {
    catalogMap.productOf!(p);
    catalogMap.catalogueItemOf!(p);
  }
});

await check('hidden product by slug', async () => {
  const list = storeApi.storeProductListSchema!.parse(
    await wp(`${STORE}/products?slug=studio-reserve-tote&per_page=1`),
  ) as unknown[];
  assert(list.length === 1, 'hidden product not returned by slug');
});

await check('categories', async () => {
  storeApi.storeCategoryListSchema!.parse(await wp(`${STORE}/products/categories?per_page=100`));
});

await check('collection data', async () => {
  storeApi.collectionDataSchema!.parse(
    await wp(
      `${STORE}/products/collection-data?catalog_visibility=catalog&calculate_stock_status_counts=1&calculate_taxonomy_counts[]=product_cat&calculate_attribute_counts[0][taxonomy]=pa_colour&calculate_attribute_counts[0][query_type]=or&calculate_attribute_counts[1][taxonomy]=pa_material&calculate_attribute_counts[1][query_type]=or`,
    ),
  );
});

await check('reviews (product page; home page also needs product_name)', async () => {
  reviews.storeReviewListSchema!.parse(await wp(`${STORE}/products/reviews?product_id=101&per_page=100`));
  const home = await wp(`${STORE}/products/reviews?per_page=30`);
  reviews.storeReviewListSchema!.parse(home);
  assert(
    Array.isArray(home) && home.every((r: { product_name?: unknown }) => typeof r.product_name === 'string'),
    'every home review needs a string product_name',
  );
});

await check('settings', async () => {
  const body = (await wp(`${PLUGIN}/settings`)) as { settings?: unknown };
  settings.settingsSchema!.parse(body.settings);
});

await check('faq', async () => {
  faq.faqSchema!.parse(await wp(`${PLUGIN}/faq`));
});

let orderKey = '';
let orderId = 0;
await check('cart: read, add, coupon (with mapping and change detection)', async () => {
  cartToken = '';
  storeCart.storeCartSchema!.parse(await wp(`${STORE}/cart`));
  await wp(`${STORE}/cart/add-item`, { method: 'POST', body: { id: 1011, quantity: 2 } });
  const cart = storeCart.storeCartSchema!.parse(
    await wp(`${STORE}/cart/apply-coupon`, { method: 'POST', body: { code: 'WELCOME10' } }),
  );
  cartMap.cartViewOf!(cart);
  cartMap.cartChanges!(cart);
});

await check('checkout: place order (rules of server/checkout.ts) and read it by key', async () => {
  const address = {
    first_name: 'Asha',
    last_name: 'Rao',
    company: '',
    address_1: '12B',
    address_2: 'MG Road',
    city: 'Pune',
    state: 'MH',
    postcode: '411001',
    country: 'IN',
    phone: '9876543210',
  };
  const placed = (await wp(`${STORE}/checkout`, {
    method: 'POST',
    body: {
      billing_address: { ...address, email: 'asha@example.test' },
      shipping_address: address,
      payment_method: 'prakriti_razorpay',
      extensions: { prakriti: { landmark: '', newsletter: false } },
    },
  })) as { order_id?: unknown; order_key?: unknown };
  assert(Number.isInteger(placed.order_id) && (placed.order_id as number) > 0, 'order_id: positive integer');
  assert(typeof placed.order_key === 'string', 'order_key: string');
  orderId = placed.order_id as number;
  orderKey = placed.order_key;
  order.orderViewOf!(order.storeOrderByKeySchema!.parse(await wp(`${PLUGIN}/orders/by-key/${orderKey}`)));
});

await check('razorpay session (rules of server/razorpay.ts sessionSchema)', async () => {
  const s = (await wp(`${PLUGIN}/razorpay/session`, {
    method: 'POST',
    body: { order_id: orderId, order_key: orderKey },
  })) as Record<string, unknown>;
  const prefill = s.prefill as Record<string, unknown> | undefined;
  assert(/^rzp_(test|live)_[A-Za-z0-9]+$/.test(String(s.key_id)), 'key_id');
  assert(/^order_[A-Za-z0-9]+$/.test(String(s.razorpay_order_id)), 'razorpay_order_id');
  assert(Number.isInteger(s.amount) && (s.amount as number) > 0, 'amount: positive integer');
  assert(s.currency === 'INR', 'currency: INR');
  assert(typeof s.name === 'string' && typeof s.description === 'string', 'name, description: strings');
  assert(
    ['name', 'email', 'contact'].every((k) => typeof prefill?.[k] === 'string'),
    'prefill: name, email, contact strings',
  );
});

await check(
  'sign-in (rules of server/schemas.ts signInResponseSchema), profile and address book',
  async () => {
    cartToken = '';
    const session = (await wp(`${PLUGIN}/auth/login`, {
      method: 'POST',
      body: { username: 'asha@example.test', password: 'Himalaya-Trail-42' },
    })) as Record<string, unknown>;
    assert(typeof session.token === 'string' && /^[a-f0-9]{24}\.[a-f0-9]{64}$/.test(session.token), 'token');
    assert(Number.isInteger(session.expires) && Number.isInteger(session.user_id), 'expires, user_id');
    bearer = session.token;
    account.profileSchema!.parse(await wp(`${PLUGIN}/account/me`));
    account.addressBookSchema!.parse(await wp(`${PLUGIN}/account/addresses`));
    // The customer's own cart, read with the Bearer token only, as the storefront does at sign-in.
    storeCart.storeCartSchema!.parse(await wp(`${STORE}/cart`));
    assert(cartToken !== '', 'a Cart-Token for the customer cart');
    bearer = '';
  },
);

await check('account: orders, own order, wishlist, review status (customer with a past order)', async () => {
  cartToken = '';
  const session = (await wp(`${PLUGIN}/auth/login`, {
    method: 'POST',
    body: { username: 'meera@example.test', password: 'Saffron-Hill-63' },
  })) as { token: string };
  bearer = session.token;
  const orders = account.ordersSchema!.parse(await wp(`${PLUGIN}/account/orders`)) as {
    orders: { id: number }[];
  };
  assert(orders.orders.length > 0, 'the fixture customer has a past order');
  order.storeOrderByKeySchema!.parse(await wp(`${PLUGIN}/account/orders/${orders.orders[0]!.id}`));
  wishlist.wpWishlistSchema!.parse(
    await wp(`${PLUGIN}/account/wishlist`, { method: 'POST', body: { item_id: 1011 } }),
  );
  reviewForm.reviewStatusSchema!.parse(await wp(`${PLUGIN}/reviews/status?product_id=101`));
  bearer = '';
  account.trackResultSchema!.parse(
    await wp(`${PLUGIN}/track`, {
      method: 'POST',
      body: { number: String(orders.orders[0]!.id), email: 'meera@example.test' },
    }),
  );
});

await check('create account (rules of server/account.ts register)', async () => {
  const reply = (await wp(`${PLUGIN}/auth/register`, {
    method: 'POST',
    body: {
      first_name: 'New',
      last_name: 'Shopper',
      email: 'contract-check@example.test',
      marketing: false,
      website: '',
    },
  })) as { result?: unknown };
  assert(reply.result === 'check_email', 'result: check_email');
});

await check('india states (rules of server/checkout.ts statesSchema)', async () => {
  const states = (await wp(`${PLUGIN}/checkout/states`)) as Record<string, unknown>;
  assert(
    Object.entries(states).every(([code, name]) => /^[A-Z]{2}$/.test(code) && typeof name === 'string'),
    'two capital letters to a name',
  );
  assert(!('DD' in states) && !('DN' in states), 'DD and DN are left out');
});

console.log(failures ? `\n${failures} contract check(s) failed` : '\nall contract checks passed');
process.exit(failures ? 1 : 0);
