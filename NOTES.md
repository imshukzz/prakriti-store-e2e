# Notes

Things found while building the suite: setup needs, places where the brief and the storefront disagree, and
what the fake WordPress assumes. Bugs in the storefront go in `BUGS.md` instead.

## Setup you need to know about

**Product photos need a hosts-file line.** Next 16 refuses to optimise images from a private or loopback IP.
The storefront lifts that only when `ALLOW_LOCAL_IMAGES=1` and the WordPress host ends in `.local`
(`next.config.mjs`). So the mock is reached as `http://mock-wp.local:8080`, which needs this line in the hosts
file (`C:\Windows\System32\drivers\etc\hosts` on Windows, as admin; `/etc/hosts` elsewhere):

```
127.0.0.1 mock-wp.local
```

Until it is there, run with `MOCK_WP_HOST=127.0.0.1`. Everything works except the photos, which fail to load.
CI will add the line with `sudo`.

**The storefront is built in place.** `scripts/storefront.ts` runs `next build --webpack` inside
`STOREFRONT_DIR`, so it replaces whatever `.next` build was there (for example one made for the Local
WordPress). It skips the build when the storefront's commit, its uncommitted changes and the test settings are
the same as last time (stamp in `.cache/storefront-build.json`). Set `FORCE_STOREFRONT_BUILD=1` to rebuild.

**The storefront's own `.env.local` is read by Next.** The launcher sets every variable that could point the
storefront somewhere else, and blanks `STAGING`, `STAGING_PASSWORD`, `PRELAUNCH` and `CANONICAL_HOST`. Next
never lets a `.env` file override a variable that is already set, even to an empty string.

**Port 3100 is shared.** The storefront's own e2e setup also uses 3100. Locally Playwright reuses a server that
is already running, so `support/global-setup.ts` checks that the storefront on 3100 reports the mock's contact
email and stops the run if it does not.

**Firefox** needs `npx playwright install firefox` once.

## Where the brief and the code disagree

| Brief                                                                                                  | What the code needs                                                                                                                           | What the suite does                                                                                                  |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `PRAKRITI_BFF_SECRET=test-bff-secret`, `REVALIDATE_SECRET=test-revalidate-secret`                      | Both at least 32 characters (`src/server/env.ts`); shorter ones make every page fail                                                          | Longer dummy values, see `.env.example`                                                                              |
| Fake Razorpay returns `razorpay_payment_id: 'pay_e2e_1'`, `razorpay_signature: 'sig_ok'` / `'sig_bad'` | The BFF accepts only `pay_[A-Za-z0-9]+` and a 64-hex signature (`src/server/schemas.ts`); `sig_ok` would be rejected before WordPress sees it | The stub signs like Razorpay: HMAC-SHA256 of `order_id\|payment_id` with a dummy key secret. `badsig` sends 64 zeros |
| Every request without the BFF secret gets 403 `prakriti_bff_required`                                  | True for the Store API. prakriti-headless's own routes use a WordPress permission check, which answers 401 `rest_forbidden`                   | The mock answers the way the plugin does                                                                             |
| `/__test/*` guarded by `x-test-control: 1`                                                             | Playwright's `webServer` readiness check cannot send headers                                                                                  | `GET /__test/health` is open; everything else needs the header                                                       |
| Storefront ready check (not specified)                                                                 | `/api/health` asks WordPress and caches the answer for 30 s, so it can say "down" for a running storefront                                    | Playwright waits on `/robots.txt`                                                                                    |

## Added beyond the brief's layout

- `scripts/check-contracts.ts` (`npm run check:contracts`): asks the running mock for every reply shape and
  parses it with the storefront's own zod schemas, then runs the storefront's mapping functions over it.
  Three schemas live in server-only modules that cannot load outside Next (Razorpay session, placed order,
  India states); those are checked rule for rule by hand.
- `scripts/storefront.ts` (build and start), `scripts/make-images.ts` (the colour JPEGs, about 5 KB each).
- `mock-wp/http.ts` (router and WordPress-style errors), `mock-wp/views.ts` (reply shapes).
- `GET /__test/orders` to read orders back. `GET /__test/calls` also takes `ip=`, so each test sees only its
  own calls.
- `support/shortcuts.ts`: add to the bag through the storefront's API, for tests where the bag is setup and
  not the thing under test.

## What the fake WordPress assumes

Checked against the storefront and prakriti-headless code unless marked "not checked".

- **Catalogue**: 14 bags in the shop plus one hidden bag reachable by its slug (15 in all).
- **Low stock** shows at 5 or fewer. This is a WooCommerce shop setting (default 2); 5 lets "Only 3 left" show.
- **Taxes** are zero. Prices include tax and the seller is not GST-registered.
- **Stock** drops when a payment is confirmed. WooCommerce's stock hold for unpaid orders is not modelled.
- **Lowering a line on read**: when stock falls below a line's quantity, the cart read lowers the line and
  keeps the chosen quantity, as WooCommerce's `normalize_cart` does (`includes/cart.php` comment).
- **Reusing an unpaid order**: checking out the same bag again updates the same pending order;
  `/checkout/release` cancels it.
- Not checked against WooCommerce's source:
  - the error code for a line above 10 (`invalid_quantity`, the one the BFF looks for)
  - `add-item` answering 201
  - the wording of "already applied" and "not applied" coupon errors (shoppers do not normally see these)

## Open questions

1. The 11th coupon try answers like "not found" (400), not 429. The plan is to assert that as current
   behaviour. Is that what you want?
2. `/shop/uncategorized`: the proxy's slug list includes it, but the page hides it. The status code still needs
   checking (Phase 2).
