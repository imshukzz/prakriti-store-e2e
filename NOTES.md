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

The hashes live in `.cache/storefront-build.json`. `FORCE_STOREFRONT_BUILD=1` rebuilds anyway. With
`STOREFRONT_IN_PLACE=1`, a storefront checkout that belongs to the run is built where it is, not copied.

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

## Two runs: main and serial

Tests that change state every test shares (stock, prices, order status, the next forced failure) are tagged
`@serial`. They run in a separate Playwright run, one at a time, and call `/__test/reset` afterwards.

- `npm test` (`scripts/run-tests.ts`) runs the main projects (chromium, firefox, mobile-chrome), then the
  serial project whatever the first run gave, each with the blob reporter, then merges both into one HTML
  report (`playwright-report/`) and `test-results/results.json`. It fails if either run failed.
- `npm run test:main`, `npm run test:serial` and `npm run report:merge` are the three steps on their own.
- `E2E_SERIAL=1` selects the serial project in `playwright.config.ts`; without it only the main projects
  exist. So a bare `npx playwright test` can never run a serial test next to the others.
- Each run keeps its own traces and screenshots (`test-results/main`, `test-results/serial`).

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
| CHK-16 "(serial) rate-limited checkout"                                                                | The checkout limit counts per client IP and per cart, and `/__test/rate-limit` sets only the test's own IP                                    | CHK-16 runs with the others: it cannot touch another test's counter                                                  |
| PAY-08 `pending`: "handler with sig_ok, while the mock's confirm route answers 5xx"                    | The BFF sends no client IP on `/razorpay/confirm`, so a forced failure cannot be aimed at one test                                            | PAY-08 stays serial, as the brief says                                                                               |

## Added beyond the brief's layout

- Tests **PDP-14** (main photo loads), **SHOP-18** (`/shop/uncategorized`, BUG-004), **BAG-16** (11th coupon
  try), **BAG-17** (adding more than the stock left), **BAG-18** (pre-order line, BUG-003), **CHK-18** (focus
  after a bag change, BUG-007). PDP-04, PDP-05, PDP-09, SHOP-07, SHOP-09, BAG-07, CHK-04, CHK-05 and CHK-06 are
  data-driven, so each case is its own test. CHK-04 and CHK-05 type character by character
  (`pressSequentially`), as a shopper does, because both fields clean their value on every keystroke.
- **Customers in the mock** (Phase 3 needed them for CHK-12 and PAY-11): `/auth/login` and `/auth/logout` with
  the plugin's answers and its sign-in limit, `/account/me` and `/account/addresses`, and each customer's own
  cart. `POST /__test/customer` makes a customer for one test, so signed-in tests never share a bag.
  `support/shortcuts.ts` `signIn()` signs in through the storefront's API; the sign-in page itself is not
  covered.
- **Pay to order page** gets 20 s instead of the 7 s default: it is several round trips plus Razorpay's script.
  Still a wait for the URL, not a delay. In the first full run, PAY-10 on Firefox took longer than 7 s.
- **Traces** stay `on-first-retry`, as the brief says. Locally nothing is retried, so no trace is kept; to get
  one, run `npm run test:main -- --trace=retain-on-failure`. Keeping a trace for every test was tried and made
  Firefox time out (see below).
- `scripts/check-contracts.ts` (`npm run check:contracts`): asks the mock for every reply shape and parses it
  with the storefront's own zod schemas, then runs the storefront's mapping functions over it. It starts the
  mock itself if it is not running. Three schemas live in server-only modules that cannot load outside Next
  (Razorpay session, placed order, India states); those are checked rule for rule by hand. It runs locally
  only, since it needs the storefront.
- `mock-wp/revalidate.ts`: after `/__test/stock`, `/__test/price` and `/__test/reset`, the mock sends the
  storefront the same signed `stock.changed` message prakriti-headless sends, and answers only once the
  storefront has taken it.
- `GET /__test/orders`; `GET /__test/calls` also takes `ip=`, so each test sees only its own calls.
- `support/shortcuts.ts`, `support/catalogue.ts` (questions about the fixtures, so tests work out what to
  expect instead of repeating numbers).

## Flaky tests seen

| When                  | Test                                    | What happened                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | What was done                                                                                                                                                                                            |
| --------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 3, runs 2 and 3 | PDP-07 on mobile-chrome                 | After Add to bag: no drawer, bag still 0. Passed 15 times out of 15 alone. With `ProductPage.add()` waiting for the answer and a trace kept, run 3 showed `POST /api/cart/items` answering **400**: Forest Hemp Tote in Forest was sold out. **Cause, in this suite:** a paid order takes stock (as in WooCommerce), and the Phase 3 payment tests bought about 20 Forest Hemp Totes across the three projects, all its stock, so tests that ran late found it sold out. The error toast had gone (4.2 s) before the screenshot. | The payment tests now buy Laptop Sleeve Bag in Slate (now Folio Bag), whose stock is not managed, so paying never changes what other tests see. `ProductPage.add()` stays: it names the failure at once. |
| Phase 3, runs 3 and 4 | 2, then 5 different tests, Firefox only | Each hit the 30 s test timeout, some while setting up the page or tearing down the context, in clusters. Infrastructure, not the storefront: it started when local runs began recording a trace for every test (`retain-on-failure`), on top of video, with 6 workers on Windows.                                                                                                                                                                                                                                                | Back to `trace: 'on-first-retry'`.                                                                                                                                                                       |
| Wrap-up check         | Chromium and serial, each test twice    | `npm run test:main -- --project=chromium --repeat-each=2`: 198 of 198. `npm run test:serial -- --repeat-each=2`: 14 of 14. Also one full run of all projects just before: 214 of 214.                                                                                                                                                                                                                                                                                                                                            | None needed. No test failed or passed only on a second try.                                                                                                                                              |

## What the fake WordPress copies, and from where

Checked against WooCommerce 11.3.0's source (in the Local site's `wp-content/plugins/woocommerce`) and
prakriti-headless:

- **Low stock** at 2 or fewer. prakriti-headless uses `wc_get_low_stock_amount()`: the product's own amount,
  then its parent's, then the option `woocommerce_notify_low_stock_amount`, default 2. No fixture sets its
  own amount. (The storefront's catalogue import, `docs/ops/import-demo-catalogue.php`, sets 3 on each product; the fixtures follow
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

### The two behaviours left open after Phase 2

Checked on 2026-12-03, against the Local by Flywheel site only (never staging or www, no call to Razorpay).

**How:** by reading the code the Local site runs: WooCommerce 11.3.0 in
`Local Sites/prakriti-wp/app/public/wp-content/plugins/woocommerce`, and prakriti-headless. Nothing was
changed on the site. A live check (filling a cart over HTTP, changing stock with WP-CLI, checking out twice)
was not possible: the Local site was not running, and it can only be started from the Local app. It also
needs care when done: it changes stock and creates orders on Local, which the storefront repo's rules
require logging in its `docs/CHANGELOG-ops.md`, and this repo must not change the storefront repo. Left open
as an option, see "Open questions".

1. **A cart read lowers a line when stock drops. Confirmed, and the mock was nearly right.** Every Store API
   cart route loads the cart and then calls `normalize_cart()` (`Routes/V1/AbstractCartRoute.php` line 225).
   That sets each line to the nearest quantity inside its limits
   (`QuantityLimits::normalize_cart_item_quantity`), using the same maximum as add and update: the stock left,
   capped at 10 by prakriti-headless. prakriti-headless records the chosen quantity only on add-item and
   update-item (`includes/cart.php`), so after a stock drop the line is lower than the chosen quantity and
   the storefront says so. **Mock change:** it now clamps to that maximum instead of to the stock alone. This
   only differs for a line above 10, which the storefront never sends.
2. **A second checkout of the same bag reuses the unpaid order. Confirmed, with a condition the mock
   lacked.** The Store API reuses the session's order only if it is still a `checkout-draft`, or if it needs
   payment (pending or failed) and its cart hash matches the cart's (`Utilities/DraftOrderTrait.php`
   `is_valid_draft_order`, `Routes/V1/Checkout.php` `create_or_update_draft_order`). The cart hash changes
   with items, quantities, prices and coupons. Otherwise it creates a new order and leaves the old one as
   it was. That is why the storefront cancels a stale order through `/checkout/release` when its own bag
   fingerprint changed. **Mock change:** orders keep a cart hash, and the mock reuses one only while it
   matches. Before, it reused a pending order even after the bag changed.

Still not modelled: WooCommerce's stock reservation for draft orders (`ReserveStock`, held for
`woocommerce_hold_stock_minutes`). Another shopper's unpaid checkout would lower the stock left; no test
depends on that.

### Live check on Local: agreed, not done yet

Approved on 2026-12-03, for the next time the Local site is running (it was not, when checked again the same
day). The rules:

- Local only (`http://prakriti-wp.local`), never staging or www.
- Logged here, in this file. `prakriti-storefront` stays untouched, `docs/CHANGELOG-ops.md` included.
- Stop before anything calls `/razorpay/session` or Razorpay's servers. Creating the unpaid WooCommerce order
  and cancelling it is fine.
- Put the stock level back, and record its value before and after.

The plan: fill a cart over the Store API, lower one variation's stock with WP-CLI below the line, read the
cart (expect the line lowered, the chosen quantity kept), check out twice with the same cart (expect the same
order id), change the cart and check out again (expect a new order id), cancel both orders, put the stock
back.

### No client IP on `/razorpay/confirm`: checked, does not matter

The storefront sends no `X-Prakriti-Client-IP` on `/razorpay/confirm` (`src/server/razorpay.ts`). Checked in
prakriti-headless whether that route limits or logs by IP: it does not. `includes/razorpay.php` uses neither
`prakriti_headless_client_ip()` nor a counter nor a logger, and no plugin-wide hook touches the Razorpay
routes. The client IP is used only for sign-in, account, coupon, checkout, form, newsletter, review, alert
and wp-login limits. Nothing to limit here anyway: the route needs the BFF secret, the order id and key,
the matching Razorpay order id and an HMAC-SHA256 signature made with the Razorpay key secret, which only
WordPress holds, so signatures cannot be guessed. The storefront also takes the order only from the
shopper's own httpOnly `pk_order` cookie. So no BUG-008. The one effect is on this suite: a forced failure of
that call cannot be aimed at one test, which is why PAY-08 runs in the serial run.

## CI (`.github/workflows/lint.yml`)

- Lint, type-check and Prettier only, on a push or pull request to `main`, or by hand. No schedule. The
  badge says "lint", so nobody reads it as the tests passing.
- The end-to-end tests and `check:contracts` need the storefront, which is a private repo, so they run locally
  only.

## Published report (`gh-pages`)

- https://imshukzz.github.io/prakriti-store-e2e/ is `playwright-report/` from one full local run (`npm test`),
  committed alone on the `gh-pages` branch with an empty `.nojekyll`. Pages serves that branch as it is.
- To publish a newer run: `npm test`, then replace everything on `gh-pages` with the new `playwright-report/`
  and `.nojekyll`, and update the "Latest report" line in the README (date, storefront commit, result).
- The report keeps the location of each `test.fail()` note as an absolute path on the machine that ran it.
  Before publishing, that folder prefix is removed from the report data inside `index.html`, so only paths
  relative to this repo are published.

## Scope: wrapped up after checkout and payment

Planned Phase 4 (accounts, wishlist, security, accessibility) was stopped before its tests ran, so none of
them are in the repo. What is ready for it:

- The fake WordPress already answers the account routes the storefront calls: create account, confirmation
  link, sign-in (with its limit), forgot and reset password, profile, address book, orders and order detail,
  guest tracking, wishlist, and review status. Emails are kept for `GET /__test/emails`, and test controls
  make an order (`POST /__test/order`) or end a customer's sessions (`POST /__test/sessions/revoke`).
  `npm run check:contracts` checks these replies against the storefront's schemas.
- Seen while planning, for whoever writes those tests: the honeypot field on Create account is not checked
  in the storefront. The BFF passes it to WordPress, which answers as usual and does nothing
  (`includes/account.php`). So "a filled honeypot sends nothing to WordPress" is not true; "nothing happens"
  is.
- Bugs found in those areas by reading the code are in `BUGS.md` as "Code only" (BUG-001, BUG-002, BUG-005),
  and BUG-006 also affects the address book and profile mobile fields.

## Open questions

1. The 11th coupon try answers like "not found" (400), not 429. BAG-16 asserts that. Is that what you want long
   term?
