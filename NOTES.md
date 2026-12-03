# Notes

Things found while building the suite: how it is set up, where the brief and the storefront disagree, and
what the fake WordPress assumes. Bugs in the storefront go in `BUGS.md` instead.

## How the suite runs the storefront

**It builds a copy, never your folder.** `scripts/storefront.ts` copies `STOREFRONT_DIR` into `.storefront/`
(gitignored), leaving out `node_modules`, `.next`, test output and every `.env*` file, then runs `npm ci` and
`next build --webpack` there. Each step runs only when needed:

| Step   | Runs when                                                                       |
| ------ | ------------------------------------------------------------------------------- |
| copy   | a SHA-256 over every source file (path and contents) differs from the last run  |
| npm ci | `package.json` or `package-lock.json` changed, or `node_modules` is missing     |
| build  | any of the above changed, or the build-time settings (`WP_BASE_URL`...) changed |

The hashes live in `.cache/storefront-build.json`. `FORCE_STOREFRONT_BUILD=1` rebuilds anyway. In CI,
`STOREFRONT_IN_PLACE=1` uses the CI's own checkout as it is.

Next prints "inferred your workspace root" during the build, because `.storefront/` sits inside a repo with its
own `package-lock.json`. That only affects standalone output tracing, which `next start` does not use.

**Port 3200**, so it never meets the storefront's own e2e setup on 3100. `support/global-setup.ts` still checks
that whatever answers on 3200 reports the fake WordPress's contact email, and stops the run if not.

**No hosts-file entry.** Next 16 refuses to optimise images from a private or loopback IP, and the storefront
lifts that only when `ALLOW_LOCAL_IMAGES=1` and the WordPress host ends in `.local` (`next.config.mjs`). The
fake WordPress is therefore `http://mock-wp.local:8080`, and `support/resolve-mock-host.cjs`, loaded into the
storefront's process with `NODE_OPTIONS=--require`, answers `mock-wp.local` with 127.0.0.1 there and passes
every other name to the real resolver. It covers `dns.lookup` (every socket: the BFF's fetch and next/image's
image fetcher, which uses `http.request` when local IPs are allowed) and `dns.promises.lookup`.

Checked: with the host set to a name that is in no hosts file (`MOCK_WP_HOST=preload-proof.local`), PDP-14 passes
in Chromium and Firefox. The `/_next/image` request answers 200 and the photo has a natural width. The hosts
line added earlier is no longer needed.

**The storefront's `.env*` files are never copied.** The launcher also sets every variable the storefront
reads and blanks `STAGING`, `STAGING_PASSWORD`, `PRELAUNCH` and `CANONICAL_HOST`.

**Firefox** needs `npx playwright install firefox` once.

## The serial project

Tests that change state every test shares (stock, prices, order status) are tagged `@serial`. They run in the
`serial` project, one at a time, after the other projects, and call `/__test/reset` afterwards. Playwright
skips a dependent project when one of its dependencies has a failure, so a failing parallel test also skips
the serial tests. To run them alone: `npx playwright test --project=serial --no-deps`.

`@mobile` tests need the phone layout (filter drawer, sticky Add to bag), so only `mobile-chrome` runs them.

## Where the brief and the code disagree

| Brief                                                                                                  | What the code needs                                                                                                                           | What the suite does                                                                                                  |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `PRAKRITI_BFF_SECRET=test-bff-secret`, `REVALIDATE_SECRET=test-revalidate-secret`                      | Both at least 32 characters (`src/server/env.ts`); shorter ones make every page fail                                                          | Longer dummy values, see `.env.example`                                                                              |
| Fake Razorpay returns `razorpay_payment_id: 'pay_e2e_1'`, `razorpay_signature: 'sig_ok'` / `'sig_bad'` | The BFF accepts only `pay_[A-Za-z0-9]+` and a 64-hex signature (`src/server/schemas.ts`); `sig_ok` would be rejected before WordPress sees it | The stub signs like Razorpay: HMAC-SHA256 of `order_id\|payment_id` with a dummy key secret. `badsig` sends 64 zeros |
| Every request without the BFF secret gets 403 `prakriti_bff_required`                                  | True for the Store API. prakriti-headless's own routes use a WordPress permission check, which answers 401 `rest_forbidden`                   | The mock answers the way the plugin does                                                                             |
| `/__test/*` guarded by `x-test-control: 1`                                                             | Playwright's `webServer` readiness check cannot send headers                                                                                  | `GET /__test/health` is open; everything else needs the header                                                       |
| Storefront ready check (not specified)                                                                 | `/api/health` asks WordPress and caches the answer for 30 s, so it can say "down" for a running storefront                                    | Playwright waits on `/robots.txt`                                                                                    |
| BAG-04 "going over stock shows 'Only {max} of this colour available.'"                                 | The bag's + button stops at the stock left, so a shopper reaches this only when stock drops while the bag is open                             | BAG-04 lowers the stock after the page loads (serial). BAG-17 covers adding too many from the product page           |

## Added beyond the brief's layout

- Tests **PDP-14** (main photo loads), **SHOP-18** (`/shop/uncategorized`, BUG-004), **BAG-16** (11th coupon
  try), **BAG-17** (adding more than the stock left), **BAG-18** (pre-order line, BUG-003). PDP-04, PDP-05, PDP-09 and SHOP-07, SHOP-09, BAG-07 are
  data-driven, so each case is its own test.
- `scripts/check-contracts.ts` (`npm run check:contracts`): asks the mock for every reply shape and parses it
  with the storefront's own zod schemas, then runs the storefront's mapping functions over it. It starts the
  mock itself if it is not running. Three schemas live in server-only modules that cannot load outside Next
  (Razorpay session, placed order, India states); those are checked rule for rule by hand. The CI lint job
  will run it (Phase 5).
- `mock-wp/revalidate.ts`: after `/__test/stock`, `/__test/price` and `/__test/reset`, the mock sends the
  storefront the same signed `stock.changed` message prakriti-headless sends, and answers only once the
  storefront has taken it.
- `GET /__test/orders`; `GET /__test/calls` also takes `ip=`, so each test sees only its own calls.
- `support/shortcuts.ts`, `support/catalogue.ts` (questions about the fixtures, so tests work out what to
  expect instead of repeating numbers).

## What the fake WordPress copies, and from where

Checked against WooCommerce 11.3.0's source (in the Local site's `wp-content/plugins/woocommerce`) and
prakriti-headless:

- **Low stock** at 2 or fewer. prakriti-headless uses `wc_get_low_stock_amount()`: the product's own amount,
  then its parent's, then the option `woocommerce_notify_low_stock_amount`, default 2. No fixture sets its
  own amount. (The storefront's demo-catalogue import sets 3 on each product; the fixtures follow
  WooCommerce's default instead.) The low-stock colour, Everyday Hemp Tote in Olive, has 2.
- **The variation's `low_stock_remaining`** (product page): `in stock && stock !== null && stock <= amount`, as
  `includes/catalog.php` builds it, so a pre-order colour at 0 reports 0 and the page still says "Available to
  pre-order".
- **The cart line's and simple product's `low_stock_remaining`**: any managed stock at or below the amount,
  floored at 0, backorders or not (`ProductSchema::get_low_stock_remaining`). This is BUG-003.
- **A line's maximum**: the stock left when stock is managed without backorders, otherwise 9999; zero stock is
  dropped by an `array_filter`, so it falls back to 9999; then prakriti-headless caps it at 10
  (`QuantityLimits::adjust_product_quantity_limit`, `includes/cart.php`).
- **Quantity errors**. The BFF branches on `woocommerce_rest_product_partially_out_of_stock` and
  `invalid_quantity` (`src/server/bag.ts`); WooCommerce sends:
  - add-item: `woocommerce_rest_product_out_of_stock`, then `woocommerce_rest_product_partially_out_of_stock`
    when stock left < (in the bag + asked), then, for a line already in the bag, `invalid_quantity` above the
    maximum. A new line is quietly lowered to the maximum. Answers 201.
  - update-item: only `invalid_quantity` ("The maximum quantity of &quot;X&quot; allowed in the cart is N", no
    full stop). It never sends a stock error.
  - unknown line key: `woocommerce_rest_cart_invalid_key`, 409.
- **Coupons**: "already applied" and "not applied" use WooCommerce's own words and codes. The storefront's own
  e2e suite asserts the "not found", "expired" and minimum-spend messages the mock uses.
- **The 11th coupon try** (`includes/cart.php`): 400 with the "not found" message, not 429. BAG-16 asserts this
  as current behaviour.

Still not checked against WooCommerce's source:

- the cart read lowering a line to the stock left (taken from the comment in `includes/cart.php`)
- reusing the unpaid order on a second checkout (taken from `src/server/checkout.ts`); WooCommerce also holds
  stock for unpaid orders, which the mock does not model

## Seen while writing tests, not bugs (yet)

- Notify me's "{colour} is sold out" looks like a heading but is a `<span>` (`NotifyMe.tsx`), so screen-reader
  users cannot jump to it. To look at in the accessibility phase.

## Open questions

1. The 11th coupon try answers like "not found" (400), not 429. BAG-16 asserts that. Is that what you want long
   term?
2. `/shop/uncategorized` answers 200 with the "not found" page. The brief said to assert current behaviour for
   it, but the storefront's own proxy is built to prevent exactly this soft 404, so it is filed as BUG-004 and
   SHOP-18 is marked `test.fail()`. Say if you would rather pin the 200.
