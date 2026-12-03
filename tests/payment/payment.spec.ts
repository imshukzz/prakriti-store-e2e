import { expect, test } from '../../fixtures/test.ts';
import { productBySlug } from '../../mock-wp/fixtures/catalogue.ts';
import { paise, rupees } from '../../support/money.ts';
import { addToBag } from '../../support/shortcuts.ts';
import { CONFIRMATION, GUEST } from '../../support/test-data.ts';

const tote = productBySlug('forest-hemp-tote');

test.describe('Payment', () => {
  test(
    'PAY-01 a successful payment lands on /order/{key} with "Thank you, {first}. Your order is in." and "Total paid"',
    {
      tag: '@smoke',
    },
    async ({ page, checkout, order, razorpay, mock }) => {
      await addToBag(page, tote.variations[0]!.id, 2);
      await checkout.goto();
      await checkout.fill(GUEST);
      await razorpay.willReturn('success');

      await checkout.agreeAndPay();

      await expect(page).toHaveURL(/\/order\/wc_order_[A-Za-z0-9]+$/);
      await expect(order.heading).toHaveText(CONFIRMATION.thanks(GUEST.firstName));
      await expect(page.getByText(CONFIRMATION.emailLine(GUEST.email))).toBeVisible();
      await expect(order.fact('Status')).toHaveText('Processing');
      await expect(order.total(CONFIRMATION.totalPaid)).toHaveText(rupees(paise(tote.price) * 2));

      // The window opened once, for the WooCommerce order's total, with the shopper's details filled in.
      expect(razorpay.opens).toHaveLength(1);
      expect(razorpay.opens[0]).toMatchObject({
        amount: paise(tote.price) * 2,
        currency: 'INR',
        prefill: { name: GUEST.name, email: GUEST.email, contact: GUEST.mobile },
      });

      // WordPress has the order as paid.
      const key = page.url().split('/order/')[1];
      const placed = (await mock.orders()).find((o) => o.key === key);
      expect(placed?.status).toBe('processing');
    },
  );
});
