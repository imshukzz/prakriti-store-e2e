import { expect, test } from '../../fixtures/test.ts';
import { productBySlug, variation } from '../../support/catalogue.ts';
import { paise, rupees } from '../../support/money.ts';
import { addToBag } from '../../support/shortcuts.ts';
import { BAG_MESSAGES, GUEST } from '../../support/test-data.ts';

/* Changes a price every test sees, so it runs in the serial run and puts the fixtures back afterwards. */
const tote = productBySlug('forest-weave-tote');
const forest = variation(tote.slug, 'forest');

test.describe('Checkout when the bag changed', { tag: '@serial' }, () => {
  test.afterEach(async ({ mock }) => {
    await mock.reset();
  });

  test('CHK-14 a price change during checkout shows the warning and places no order', async ({
    page,
    checkout,
    mock,
    razorpay,
  }) => {
    const before = paise(tote.price);
    const after = before + 20_000;
    await addToBag(page, forest.id);
    await checkout.goto();
    await checkout.fill(GUEST);

    await mock.setPrice(forest.id, after);
    await checkout.agreeAndPay();

    await expect(checkout.notices).toHaveRole('alert');
    await expect(checkout.notices).toHaveText(
      BAG_MESSAGES.priceChanged(tote.name, forest.name, rupees(before), rupees(after)),
    );
    // The page now shows WooCommerce's new total, and nothing was sent to the Store API checkout.
    await expect(checkout.pay).toHaveText(`Pay ${rupees(after)} with Razorpay`);
    const placed = (await mock.calls('/wc/store/v1/checkout')).filter((c) => c.method === 'POST');
    expect(placed).toHaveLength(0);
    expect(razorpay.opens).toHaveLength(0);
  });

  test('CHK-18 after a bag change at checkout, focus moves to the warning', async ({
    page,
    checkout,
    mock,
  }) => {
    await addToBag(page, forest.id);
    await checkout.goto();
    await checkout.fill(GUEST);

    await mock.setPrice(forest.id, paise(tote.price) + 20_000);
    await checkout.agreeAndPay();
    await expect(checkout.notices).toBeVisible();

    // BUG-007 in BUGS.md: focus stays on the Pay button. Remove test.fail() once fixed.
    test.fail();
    await expect(checkout.notices).toBeFocused();
  });
});
