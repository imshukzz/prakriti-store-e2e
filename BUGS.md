# Bugs found

Bugs in the Prakriti storefront found while writing these tests. A test that shows a bug is marked
`test.fail()` and points here; once the storefront is fixed, the test starts failing as "unexpectedly
passed", which is the signal to remove `test.fail()`.

Paths starting `src/` are in `prakriti-storefront/storefront`; paths starting `wordpress/` are in the same
repo. "Code only" means found by reading the code, no test yet: those are in parts of the shop this suite does
not cover (accounts, accessibility).

| ID      | Title                                                       | Severity | Evidence  |
| ------- | ----------------------------------------------------------- | -------- | --------- |
| BUG-001 | Order status wording differs between pages                  | Low      | Code only |
| BUG-002 | Address book and checkout disagree on messages and states   | Low      | Code only |
| BUG-003 | A pre-order line in the bag says "Only 0 left"              | Medium   | BAG-18    |
| BUG-004 | `/shop/uncategorized` is a "not found" page with status 200 | Low      | SHOP-18   |
| BUG-005 | Notify me's title looks like a heading but is not one       | Low      | Code only |
| BUG-006 | A mobile number typed with 91 becomes a wrong, valid number | High     | CHK-04    |
| BUG-007 | Focus stays on Pay when the bag changed during checkout     | Low      | CHK-18    |
| BUG-008 | BAG-03 fails on Firefox under full parallel load            | Flaky    | BAG-03    |
| BUG-009 | PAY-06 fails on Firefox under full parallel load            | Flaky    | PAY-06    |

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

**Evidence:** found by reading the code, no test yet. The account pages are not covered by this suite.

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

**Evidence:** found by reading the code, no test yet. The account pages are not covered by this suite.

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

---

## BUG-005 Notify me's title looks like a heading but is not one

**Severity:** Low. Accessibility (WCAG 2.2, 1.3.1 Info and Relationships).

**Steps**

1. Open a bag on a sold-out colour, for example Forest Hemp Tote in Sand.
2. With a screen reader, list the page's headings, or jump to the next heading from the colour picker.

**Expected:** "Sand is sold out" is a heading, as it looks, so it is in the headings list.

**Actual:** it is a `<span>` with the heading style (`pk-h4`), so it is not in the headings list and heading
navigation skips it. The same goes for the "You are on the list" / "Check your email" title shown after
sending the form.

**Where:** `src/components/product/NotifyMe.tsx` line 99 (the form's title) and line 85 (the title after
sending).

**Evidence:** found by reading the code while writing PDP-08 (which finds the title by its words), no test
yet. Accessibility is not covered by this suite.

**Possible fix:** an `h2` (or the level that fits under the product heading) with the same class.

---

## BUG-006 A mobile number typed with 91 becomes a wrong, valid number

**Severity:** High. The order is accepted with a mobile number the shopper did not give, and nothing on
screen says so. On a shipped order the courier cannot reach the customer, and delivery updates go to the wrong
number.

**Steps**

1. Add a bag and open `/checkout`.
2. In "Mobile number", type `919876543210` (or `+91 98765 43210`).
3. Look at the field, then fill in the rest and pay.

**Expected:** `9876543210`. `src/lib/checkout/form.ts` (lines 49-53) says a leading 91, "typed as +91 or
pasted", is dropped.

**Actual:** the field shows `9198765432`. That passes every check (10 digits starting 9), so the order is
placed with it.

**Why:** the field keeps digits only and cuts to 10 on every keystroke
(`src/components/checkout/CheckoutPage.tsx` line 434, `mobileDigits(v).slice(0, 10)`), and allows 11
characters (line 432). `mobileDigits` drops the 91 only when the value has exactly 12 digits, which never
happens while typing: once there are 10 digits, each further keystroke is cut back to the first 10. Pasting
was not tested; `maxLength={11}` cuts a pasted `+91 98765 43210` to `+91 98765 4` before the clean-up runs,
which would leave 8 digits and an error.

**Also affected (same code, not yet tested):** the address book's mobile field
(`src/components/account/AddressBook.tsx` lines 154-155) and the profile's (`ProfileForm.tsx` lines
119-123).

**Evidence:** `tests/checkout/form-errors.spec.ts` CHK-04, cases "typed with +91" and "typed with 91" (marked
`test.fail()`), in Chromium and Firefox.

**Possible fix:** clean the whole typed value with `mobileDigits` before cutting it, and treat 11 or 12 digits
starting with 91 (or 0) as a prefix to drop. Or keep the raw text in the field and clean it on submit.

---

## BUG-007 Focus stays on Pay when the bag changed during checkout

**Severity:** Low. Accessibility. The warning has `role="alert"`, so screen readers still read it out, but
keyboard and screen-reader users are left on the Pay button, below the warning, and the page does not scroll
to it.

**Steps**

1. Fill in checkout. Before paying, change the bag in WordPress (a price change, less stock).
2. Press Pay.

**Expected:** focus moves to the warning (`#co-notices`), as the code intends (`focusLater('co-notices')`).

**Actual:** focus stays on the Pay button. The warning is on the page, but `document.activeElement` is still
the button 1 s later.

**Why (likely):** the "bag changed" answer arrives after an `await`, so `setNotices` is not rendered in the same
step. `focusLater` (`src/components/checkout/CheckoutPage.tsx` lines 85-90) runs `getElementById` in a
`setTimeout(0)`, which seems to fire before React has drawn the warning, finds nothing and does not try again
(lines 280-283). The error summary for invalid fields works because it is set in the same click, before any
`await`. Server-side field errors (the `invalid` case, line 277) follow the same pattern and may have the same
problem.

**Evidence:** `tests/checkout/bag-changed.spec.ts` CHK-18 (marked `test.fail()`). Seen with a probe that logged
`document.activeElement` every 150 ms for about 1 s: always the button.

**Possible fix:** move focus in an effect that runs when `notices` changes, or give `focusLater` a few frames
to find the element.

---

## BUG-008 BAG-03 fails on Firefox under full parallel load

**Severity:** Flaky. Seen once, Firefox only. Not marked `test.fail()`: it passes on its own.

**Run:** `npm test` on 6 December 2026, storefront `963b9a3`, this suite `772e54a` (branch `content-refresh`),
Playwright 1.64.1, Windows 11, 12 logical CPUs, default local workers (6), no retries. Main projects: 207
passed, 2 failed (this and BUG-009), both on Firefox; serial project 7 of 7. The same tests passed on Chromium
and mobile-chrome in that run, and on every browser in the run before it.

**Test:** `tests/bag/drawer.spec.ts` BAG-03, "the stepper raises and lowers a line". It took 41.6 s.

**Actual:** `Test timeout of 30000ms exceeded`, while line 39 was still waiting for
`expect(bag.quantityOf(tote.name)).toHaveText('2')` after pressing plus. The last value it saw was `""`.

**Rerun:** `npm run test:main -- --project=firefox --repeat-each=5 tests/bag/drawer.spec.ts
tests/payment/payment.spec.ts -g "BAG-03|PAY-06"`: 5 of 5 passed.

**Checked: the drawer does not show an empty quantity.** The stepper renders `{line.quantity}` straight into
its `<span>` (`src/components/cart/CartParts.tsx`, `LineStepper`), with no loading state that could empty it.
A probe watched the drawer with a `MutationObserver` and logged every value of the span from before plus until
"2" was showing: 20 runs with 8 Firefox workers, then 40 runs with 12. Every run that got that far saw exactly
`"1"`, then `"2"`, never an empty value.

**Why (likely):** the 30 s test budget runs out under load. The probe's failures (6 of 60) were all timeouts:
four while tearing down the context, one before the bag line had appeared, one in the test body. The trace of
one showed 12.8 s gone before the test body started (7.6 s launching Firefox, 4.4 s opening the page). The `""`
in the original report could not be explained: its video and snapshot were overwritten by the rerun. BAG-03
already waits for the real quantity (`toHaveText` retries), with no fixed wait.

**Evidence:** the run above. NOTES.md, "Flaky tests seen", has earlier Firefox timeouts under load.

---

## BUG-009 PAY-06 fails on Firefox under full parallel load

**Severity:** Flaky. Seen once, Firefox only. Not marked `test.fail()`: it passes on its own.

**Run:** the same run as BUG-008 (6 December 2026, storefront `963b9a3`, this suite `772e54a`, Playwright
1.64.1, 6 local workers, no retries).

**Test:** `tests/payment/payment.spec.ts` PAY-06, "when checkout.js never loads, Pay says 'The payment window
could not open...'". It took 46.7 s.

**Actual:** the alert "Payment not completed" with "The payment window could not open. Check your internet
connection and try again." was not found within the test's 15 s (line 139). The page waits up to 8 s for
Razorpay's script before showing it (`src/components/checkout/CheckoutPage.tsx`, `pay()`).

**Rerun:** 5 of 5 passed on Firefox, 16 to 22 s each (same command as BUG-008).

**Why:** not looked into yet. The storefront has 15 s to show a message it shows after 8 s, so under load the
margin is small. The run's video and snapshot were overwritten by the rerun.

**Evidence:** the run above.
