# Bugs found

Bugs in the Prakriti storefront found while writing these tests. A test that shows a bug is marked
`test.fail()` and points here; once the storefront is fixed, the test starts failing as "unexpectedly
passed", which is the signal to remove `test.fail()`.

Paths starting `src/` are in `prakriti-storefront/storefront`; paths starting `wordpress/` are in the same
repo.

| ID      | Title                                                       | Severity | Evidence  |
| ------- | ----------------------------------------------------------- | -------- | --------- |
| BUG-001 | Order status wording differs between pages                  | Low      | Phase 3/4 |
| BUG-002 | Address book and checkout disagree on messages and states   | Low      | Phase 4   |
| BUG-003 | A pre-order line in the bag says "Only 0 left"              | Medium   | BAG-18    |
| BUG-004 | `/shop/uncategorized` is a "not found" page with status 200 | Low      | SHOP-18   |

---

## BUG-001 Order status wording differs between pages

**Severity:** Low. Confusing, not harmful.

**Steps**

1. Place an order and leave it unpaid (or let the payment stay pending).
2. Open the order confirmation page `/order/{key}`.
3. Sign in and open the same order under Account → Orders.

**Expected:** the same status has the same name everywhere.

**Actual:** the confirmation page says "Payment pending" for `pending` and `on-hold`, and "Completed" for
`completed`. The account pages say "Awaiting payment", "On hold" and "Shipped" for the same statuses.

**Where:** `src/lib/checkout/order.ts` (`STATUS_LABEL`, lines 117-124) and `src/lib/account/status.ts`
(`ORDER_STATUS`, lines 8-16).

**Evidence:** reported in the brief; tests come with the payment and account phases.

---

## BUG-002 Address book and checkout disagree on messages and states

**Severity:** Low.

**Steps**

1. In Account → Addresses, leave "Full name" empty and save.
2. Send the same address straight to the BFF with a three-letter state code.

**Expected:** the same rules and the same words as checkout.

**Actual:**

- The address book's own message is "Enter the full name." (`src/lib/account/forms.ts` line 28), while
  WordPress, which checks address-book saves with the checkout rules
  (`wordpress/prakriti-headless/includes/account.php` line 557), answers "Enter your full name.".
- The address book accepts a 2 or 3 letter state code (`src/lib/account/forms.ts` line 96, `^[A-Z]{2,3}$`);
  checkout requires exactly 2 (`src/lib/checkout/form.ts` line 76, `^[A-Z]{2}$`). WooCommerce's Indian codes
  are all 2 letters, so a 3-letter code passes the storefront and is refused by WordPress.

**Evidence:** reported in the brief; tests come with the account phase.

---

## BUG-003 A pre-order line in the bag says "Only 0 left"

**Severity:** Medium. Shoppers see a contradiction on a bag they can still buy, and may think it is sold out.

**Steps**

1. Add a colour that is on backorder (stock 0, backorders allowed) to the bag. In the fixtures: Big Haul Tote in
   Slate.
2. Open the bag page or the bag drawer.

**Expected:** no low-stock line. The product page calls the same colour "Available to pre-order".

**Actual:** the line reads "Only 0 left".

**Why:** WooCommerce's Store API reports `low_stock_remaining` for any managed stock at or below the
low-stock amount, floored at 0, without looking at backorders (WooCommerce 11.3.0,
`src/StoreApi/Schemas/V1/ProductSchema.php`, `get_low_stock_remaining`). The storefront prints any non-null
value as "Only {n} left" (`src/lib/cart/map.ts` line 84) and never reads the line's `backorders_allowed`,
which the same reply carries. The product page avoids this because it checks for backorders before low
stock (`src/lib/catalog/map.ts` `stockOf`).

**Evidence:** `tests/bag/stock.spec.ts` BAG-18 (marked `test.fail()`). The fake WordPress copies WooCommerce's
rule (`mock-wp/state.ts` `cartLowStock`). Not yet seen on the Local or staging site.

**Possible fix:** in `lineOf`, show low stock only when `backorders_allowed` is false (add it to
`src/lib/cart/store-cart.ts`), or only when `low_stock_remaining > 0`.

---

## BUG-004 `/shop/uncategorized` is a "not found" page with status 200

**Severity:** Low. Nothing links to it, but a crawler or a mistyped link gets a soft 404.

**Steps**

1. Open `/shop/uncategorized`.

**Expected:** HTTP 404, like `/shop/no-such-category` (SHOP-04). The storefront's proxy exists to send a real
404 for unknown collection slugs before the page shell goes out.

**Actual:** the page says "We cannot find that page" but answers HTTP 200.

**Why:** the proxy's slug list (`src/server/slug-index.ts` line 37) takes every WooCommerce category,
`uncategorized` included, so the proxy lets the request through. The page then hides that category
(`src/server/catalog.ts` `getCategories` drops it) and calls `notFound()` (`src/app/shop/[category]/page.tsx`
line 27). By then the page shell has gone out with 200.

**Evidence:** `tests/shop/listing.spec.ts` SHOP-18 (marked `test.fail()`).

**Possible fix:** leave `uncategorized` out of the proxy's category set, the same way `getCategories` does.
