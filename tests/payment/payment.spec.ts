import type { Page } from '@playwright/test';
import { expect, test } from '../../fixtures/test.ts';
import type { CheckoutPage } from '../../pages/CheckoutPage.ts';
import { productBySlug, variation } from '../../support/catalogue.ts';
import { paise, rupees } from '../../support/money.ts';
import { addToBag, signIn } from '../../support/shortcuts.ts';
import { bagButtonName, CONFIRMATION, GUEST, PAYMENT_MESSAGES } from '../../support/test-data.ts';

// Stock not managed: paying for it never changes what other tests see (see the fixture).
const sleeve = productBySlug('laptop-sleeve-bag');
const slate = variation(sleeve.slug, 'slate');
const ORDER_URL = /\/order\/wc_order_[A-Za-z0-9]+$/;
/**
 * Pay to order page is several round trips (checkout, Razorpay session, the window, confirm) plus loading
 * Razorpay's script, so it gets more than the 7 s default. It is still a wait for a condition, not a delay.
 */
const PAYMENT = { timeout: 20_000 };

/** Two Laptop Sleeve Bags and a filled-in checkout, ready to pay. */
async function readyToPay(page: Page, checkout: CheckoutPage) {
  await addToBag(page, slate.id, 2);
  await checkout.goto();
  await checkout.fill(GUEST);
}

test.describe('Payment', () => {
  test(
    'PAY-01 a successful payment lands on /order/{key} with "Thank you, {first}. Your order is in." and "Total paid"',
    { tag: '@smoke' },
    async ({ page, checkout, order, razorpay, mock }) => {
      await readyToPay(page, checkout);
      await razorpay.willReturn('success');

      await checkout.agreeAndPay();

      await expect(page).toHaveURL(ORDER_URL, PAYMENT);
      await expect(order.heading).toHaveText(CONFIRMATION.thanks(GUEST.firstName));
      await expect(page.getByText(CONFIRMATION.emailLine(GUEST.email))).toBeVisible();
      await expect(order.fact('Status')).toHaveText('Processing');
      await expect(order.total(CONFIRMATION.totalPaid)).toHaveText(rupees(paise(sleeve.price) * 2));

      // The window opened once, for the WooCommerce order's total, with the shopper's details filled in.
      expect(razorpay.opens).toHaveLength(1);
      expect(razorpay.opens[0]).toMatchObject({
        amount: paise(sleeve.price) * 2,
        currency: 'INR',
        prefill: { name: GUEST.name, email: GUEST.email, contact: GUEST.mobile },
      });

      // WordPress has the order as paid.
      const key = page.url().split('/order/')[1];
      const placed = (await mock.orders()).find((o) => o.key === key);
      expect(placed?.status).toBe('processing');
    },
  );

  test('PAY-02 after a successful payment the bag is empty and the header count is cleared', async ({
    page,
    context,
    checkout,
    header,
    razorpay,
  }) => {
    await readyToPay(page, checkout);
    await razorpay.willReturn('success');
    await checkout.agreeAndPay();
    await expect(page).toHaveURL(ORDER_URL, PAYMENT);

    await expect(header.bagButton).toHaveAccessibleName(bagButtonName(0));
    const cookies = await context.cookies();
    expect(cookies.map((c) => c.name)).not.toContain('pk_bag');
    expect(cookies.map((c) => c.name)).not.toContain('pk_cart');

    await page.goto('/cart');
    await expect(page.getByRole('heading', { name: 'Your bag is empty' })).toBeVisible();
  });

  test('PAY-03 a declined payment shows "Payment not completed" with the declined text and keeps the bag', async ({
    page,
    checkout,
    razorpay,
  }) => {
    await readyToPay(page, checkout);
    await razorpay.willReturn('fail');

    await checkout.agreeAndPay();

    await expect(checkout.paymentFailure(PAYMENT_MESSAGES.declined)).toBeVisible();
    await expect(checkout.paymentSection).toBeFocused();
    await expect(page).toHaveURL('/checkout');
    await expect(checkout.pay).toHaveText(`Pay ${rupees(paise(sleeve.price) * 2)} with Razorpay`);
    await expect(checkout.pay).toBeEnabled();
  });

  test('PAY-04 closing the payment window shows "You closed the payment window before paying..."', async ({
    page,
    checkout,
    razorpay,
  }) => {
    await readyToPay(page, checkout);
    await razorpay.willReturn('dismiss');

    await checkout.agreeAndPay();

    await expect(checkout.paymentFailure(PAYMENT_MESSAGES.closed)).toBeVisible();
    await expect(page).toHaveURL('/checkout');
  });

  test('PAY-05 a payment whose signature does not match shows "We could not confirm this payment yet..."', async ({
    page,
    checkout,
    razorpay,
    mock,
  }) => {
    await readyToPay(page, checkout);
    await razorpay.willReturn('badsig');

    await checkout.agreeAndPay();

    await expect(checkout.paymentFailure(PAYMENT_MESSAGES.notConfirmed)).toBeVisible();
    await expect(page).toHaveURL('/checkout');
    // WordPress refused it, so the order is still unpaid.
    const placed = (await mock.orders()).filter((o) => o.razorpayOrderId === razorpay.opens[0]?.order_id);
    expect(placed).toHaveLength(1);
    expect(placed[0]!.status).toBe('pending');
  });

  test('PAY-06 when checkout.js never loads, Pay says "The payment window could not open..."', async ({
    page,
    checkout,
    razorpay,
  }) => {
    razorpay.blockScript();
    await readyToPay(page, checkout);

    await checkout.agreeAndPay();

    // The page waits up to 8 s for Razorpay's script before giving up (CheckoutPage.tsx pay()).
    await expect(checkout.paymentFailure(PAYMENT_MESSAGES.noWindow)).toBeVisible({ timeout: 15_000 });
    expect(razorpay.opens).toHaveLength(0);
  });

  test('PAY-07 paying again after a failure reuses the same unpaid order', async ({
    page,
    checkout,
    order,
    razorpay,
    mock,
  }) => {
    await readyToPay(page, checkout);
    await razorpay.willReturn('fail');
    await checkout.agreeAndPay();
    await expect(checkout.paymentFailure(PAYMENT_MESSAGES.declined)).toBeVisible();

    await razorpay.willReturn('success');
    await checkout.pay.click();
    await expect(page).toHaveURL(ORDER_URL, PAYMENT);
    await expect(order.heading).toHaveText(CONFIRMATION.thanks(GUEST.firstName));

    // Two windows, one Razorpay order, one WooCommerce order.
    expect(razorpay.opens).toHaveLength(2);
    expect(razorpay.opens[1]!.order_id).toBe(razorpay.opens[0]!.order_id);
    const placed = (await mock.calls('/wc/store/v1/checkout')).filter((c) => c.method === 'POST');
    expect(placed).toHaveLength(2);
    const orders = (await mock.orders()).filter((o) => o.razorpayOrderId === razorpay.opens[0]!.order_id);
    expect(orders).toHaveLength(1);
    expect(orders[0]!.status).toBe('processing');
  });

  test('PAY-09 an unknown order key answers HTTP 404', async ({ page }) => {
    const response = await page.goto('/order/wc_order_NoSuchOrder123');

    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('We cannot find that page');
  });

  test('PAY-10 a guest is offered "Create an account to track orders" with the email filled in', async ({
    page,
    checkout,
    razorpay,
  }) => {
    await readyToPay(page, checkout);
    await razorpay.willReturn('success');
    await checkout.agreeAndPay();
    await expect(page).toHaveURL(ORDER_URL, PAYMENT);

    await expect(page.getByRole('link', { name: 'Create an account to track orders' })).toHaveAttribute(
      'href',
      `/account/register?email=${encodeURIComponent(GUEST.email)}`,
    );
    await expect(page.getByRole('link', { name: 'View order in your account' })).toHaveCount(0);
  });

  test('PAY-11 a signed-in customer is offered "View order in your account"', async ({
    page,
    checkout,
    order,
    razorpay,
    mock,
  }) => {
    const customer = await mock.createCustomer();
    await signIn(page, customer.email, customer.password);
    await addToBag(page, slate.id);
    await checkout.goto();
    await expect(checkout.savedAddress('Home')).toBeChecked();
    await razorpay.willReturn('success');

    await checkout.agreeAndPay();

    await expect(page).toHaveURL(ORDER_URL, PAYMENT);
    await expect(order.heading).toHaveText(CONFIRMATION.thanks(customer.firstName));
    const key = page.url().split('/order/')[1];
    const placed = (await mock.orders()).find((o) => o.key === key)!;
    expect(placed.customerId).toBe(customer.id);
    await expect(page.getByRole('link', { name: 'View order in your account' })).toHaveAttribute(
      'href',
      `/account/orders/${placed.id}`,
    );
    await expect(page.getByRole('link', { name: 'Create an account to track orders' })).toHaveCount(0);
  });
});
