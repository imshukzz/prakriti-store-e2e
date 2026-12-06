# prakriti-store-e2e

[![lint](https://github.com/imshukzz/prakriti-store-e2e/actions/workflows/lint.yml/badge.svg)](https://github.com/imshukzz/prakriti-store-e2e/actions/workflows/lint.yml)

The end-to-end test suite for the Prakriti storefront. Prakriti is a headless WooCommerce shop for cotton bags
with leather details; its storefront is a Next.js app that talks to WordPress through its own server. These tests drive
the real storefront in Chromium, Firefox and a Pixel 7, from the shop to a paid order, against a fake
WordPress and a fake Razorpay.

The end-to-end tests were run locally against the storefront, which is a private repo. They can also run in
a CI/CD pipeline that can check out the storefront: they need Node 24, the Playwright browsers and that
checkout (`STOREFRONT_DIR`, with `STOREFRONT_IN_PLACE=1` to build it where it is). This repo's CI runs only
lint, type checks and formatting, so its badge says "lint", not that the tests pass.

## How it works

```mermaid
flowchart LR
  PW["Playwright<br/>Chromium, Firefox, Pixel 7"] -->|pages and /api| SF["Prakriti storefront<br/>Next.js on :3200"]
  SF -->|Store API and plugin routes| WP["Fake WordPress<br/>mock-wp on :8080"]
  PW -.->|/__test controls: stock, prices, failures| WP
  PW -.->|serves checkout.js| RZ["Fake Razorpay<br/>in the browser"]
```

## Why a fake WordPress

The browser never calls WordPress: the storefront's server does. So the tests replace WordPress, not the
browser's network. The fake answers in the same shapes, codes and words as WooCommerce and the shop's own
plugin, checked against the storefront's own schemas (`npm run check:contracts`). No real order, payment or
customer is touched, every run starts from the same data, and a test can set up a sold-out colour or a failed
payment in one call.

## What is covered

| Area            | Tests | For example                                                           |
| --------------- | ----: | --------------------------------------------------------------------- |
| Shop and search |    21 | filters in the URL, sort, load more, search synonyms, real 404s       |
| Product page    |    21 | colours, stock lines, quantity limits, photo loads, origin line       |
| Bag and coupons |    20 | stepper, undo, save for later, coupon errors, stock and price changes |
| Checkout        |    36 | every field rule with the exact message, saved addresses, rate limit  |
| Payment         |    11 | success, declined, closed, bad signature, retry reuses the order      |

109 tests, 214 runs per suite. Each test has an ID from the test plan (`SHOP-01`, `PAY-07`...).

Not covered yet: accounts, wishlist and accessibility. The fake WordPress already answers the account and
wishlist routes (see `NOTES.md`).

## Bugs found

Seven bugs in the storefront, written up in [BUGS.md](BUGS.md). A test that shows one is marked `test.fail()`,
so it turns red as soon as the bug is fixed.

| ID      | Bug                                                                     | Severity | Test      |
| ------- | ----------------------------------------------------------------------- | -------- | --------- |
| BUG-006 | A mobile number typed with 91 becomes a wrong number that passes checks | High     | CHK-04    |
| BUG-003 | A pre-order line in the bag says "Only 0 left"                          | Medium   | BAG-18    |
| BUG-004 | `/shop/uncategorized` shows "not found" with status 200                 | Low      | SHOP-18   |
| BUG-007 | Focus stays on Pay when the bag changed during checkout                 | Low      | CHK-18    |
| BUG-001 | An order's status has different names on different pages                | Low      | Code only |
| BUG-002 | The address book and checkout disagree on messages and state codes      | Low      | Code only |
| BUG-005 | Notify me's title looks like a heading but is not one                   | Low      | Code only |

## Run it locally

Needs Node 24 and the `prakriti-storefront` repo next to this one (or `STOREFRONT_DIR` in `.env`, see
`.env.example`).

```bash
npm ci
npx playwright install chromium firefox
npm test                  # main tests, then serial tests, then one merged report
npm run report            # open the report
npm run check:contracts   # the fake WordPress against the storefront's schemas
```

The first run copies the storefront into `.storefront/` and builds it, which takes a few minutes. Later runs
skip that unless the storefront's code changed.

Locally, at most 3 Firefox tests run at once (`workers: 3` on the `firefox` project in `playwright.config.ts`).
With Playwright's default, half the CPU threads (6 on a 12-thread machine), Firefox tests hit the 30 s timeout
under load (BUGS.md, BUG-008 and BUG-009). CI keeps its 2 workers in all.

### Serial tests run only through `npm test`

Tests that change state every test shares (stock, prices, the next forced failure) are tagged `@serial`. They
run one at a time, in a second Playwright run, only when `E2E_SERIAL=1` is set. `npm test` (and
`npm run test:serial`) set it for you. A plain `npx playwright test` runs only the main tests and skips the
serial ones, so it can never run a serial test next to the others.

| Command               | Runs                                                               |
| --------------------- | ------------------------------------------------------------------ |
| `npm test`            | main tests, then serial tests (even if main failed), merged report |
| `npm run test:main`   | main tests only (Chromium, Firefox, Pixel 7)                       |
| `npm run test:serial` | serial tests only                                                  |
| `npx playwright test` | main tests only                                                    |

## Latest report

https://imshukzz.github.io/prakriti-store-e2e/ is the HTML report of a full local run (`npm test`) against
`prakriti-storefront` at commit `1b447b2`, on 3 December 2026: 214 of 214 runs passed, counting the
`test.fail()` tests that show the known bugs.

## More

- [NOTES.md](NOTES.md): how the suite is set up, where it differs from the plan and why, what the fake
  WordPress copies from WooCommerce and how that was checked, flaky tests seen.
- [BUGS.md](BUGS.md): the bugs, with steps, expected and actual, and where in the code.
