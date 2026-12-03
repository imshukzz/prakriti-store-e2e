import { expect, test } from '../../fixtures/test.ts';
import { productBySlug, variation } from '../../support/catalogue.ts';
import { paise, rupees } from '../../support/money.ts';
import { addToBag } from '../../support/shortcuts.ts';
import { CONFIRMATION, GUEST } from '../../support/test-data.ts';

/*
 * The forced failure of /razorpay/confirm is a queue every test shares (the BFF sends no client IP on that
 * call, so it cannot be scoped to one test), so this runs in the serial run.
 */
// Stock not managed: paying for it never changes what other tests see (see the fixture).
const sleeve = productBySlug('laptop-sleeve-bag');
const slate = variation(sleeve.slug, 'slate');

test.describe('Payment confirmed later', { tag: '@serial' }, () => {
  test.afterEach(async ({ mock }) => {
    await mock.reset();
  });

  test('PAY-08 when WordPress cannot confirm the payment, the order page says "Your payment is being confirmed"', async ({
    page,
    checkout,
    order,
    razorpay,
  }) => {
    await addToBag(page, slate.id);
    await checkout.goto();
    await checkout.fill(GUEST);
    // Razorpay reports success, but the confirm call to WordPress fails (502) once.
    await razorpay.willReturn('pending');

    await checkout.agreeAndPay();

    // Several round trips and Razorpay's script: more than the 7 s default (see payment.spec.ts).
    await expect(page).toHaveURL(/\/order\/wc_order_[A-Za-z0-9]+$/, { timeout: 20_000 });
    await expect(order.heading).toHaveText(CONFIRMATION.pending);
    await expect(page.getByText(CONFIRMATION.pendingLine)).toBeVisible();
    await expect(order.fact('Status')).toHaveText('Payment pending');
    await expect(order.total(CONFIRMATION.totalAwaiting)).toHaveText(rupees(paise(sleeve.price)));
    await expect(page.getByText('Razorpay, awaiting confirmation')).toBeVisible();
  });
});
