import { expect, test } from '../../fixtures/test.ts';
import { LEGAL } from '../../mock-wp/fixtures/legal.ts';
import { productBySlug, variation } from '../../support/catalogue.ts';
import { paise, rupees } from '../../support/money.ts';
import { addToBag, signIn } from '../../support/shortcuts.ts';
import { GUEST, PAYMENT_MESSAGES } from '../../support/test-data.ts';

const tote = productBySlug('forest-weave-tote');
const forest = variation(tote.slug, 'forest');

test.describe('Checkout page', () => {
  test('CHK-01 an empty bag shows "There is nothing to check out"', async ({ page, checkout }) => {
    await checkout.goto();

    await expect(checkout.heading).toHaveText('There is nothing to check out');
    await expect(page.getByText('Your bag is empty. Add a bag, then come back here.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Shop the collection' })).toHaveAttribute('href', '/shop');
    await expect(checkout.pay).toHaveCount(0);
  });

  test('CHK-10 "Read the terms" opens the policy in a dialog and "Back to checkout" closes it', async ({
    page,
    checkout,
  }) => {
    await addToBag(page, forest.id);
    await checkout.goto();
    await checkout.field('name').fill(GUEST.name);

    await page.getByRole('button', { name: 'Read the terms' }).click();
    const dialog = page.getByRole('dialog', { name: LEGAL.terms.title });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Test terms for the end-to-end suite.')).toBeVisible();

    await dialog.getByRole('button', { name: 'Back to checkout' }).click();
    await expect(dialog).toBeHidden();
    // What was typed stays.
    await expect(checkout.field('name')).toHaveValue(GUEST.name);
  });

  test('CHK-11 a guest sees "Have an account? Sign in", linking back to checkout after signing in', async ({
    page,
    checkout,
  }) => {
    await addToBag(page, forest.id);
    await checkout.goto();

    await expect(page.getByText('Have an account?')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute(
      'href',
      '/account/sign-in?next=%2Fcheckout',
    );
    await expect(checkout.signedInAs).toHaveCount(0);
    await expect(checkout.field('email')).toBeEditable();
  });

  test('CHK-12 a signed-in customer sees "Signed in as", their saved addresses and a read-only email', async ({
    page,
    checkout,
    mock,
  }) => {
    const customer = await mock.createCustomer();
    await signIn(page, customer.email, customer.password);
    await addToBag(page, forest.id);
    await checkout.goto();

    await expect(checkout.signedInAs).toHaveText(`Signed in as ${customer.email}`);
    await expect(checkout.savedAddress('Home')).toBeChecked();
    await expect(checkout.savedAddress('Office')).not.toBeChecked();
    await expect(checkout.savedAddress('Use a new address')).toBeVisible();
    // A saved address is used as it is: no address form.
    await expect(checkout.field('house')).toHaveCount(0);

    await checkout.savedAddress('Use a new address').check();
    await expect(checkout.field('email')).toHaveValue(customer.email);
    await expect(checkout.field('email')).not.toBeEditable();
    await expect(page.getByText('Your account email. The confirmation goes here.')).toBeVisible();
    await expect(checkout.field('house')).toHaveValue('');
  });

  test('CHK-13 the Pay button reads "Pay {total} with Razorpay" and cash on delivery is ruled out', async ({
    page,
    checkout,
  }) => {
    await addToBag(page, forest.id, 2);
    await checkout.goto();

    await expect(checkout.pay).toHaveText(`Pay ${rupees(paise(tote.price) * 2)} with Razorpay`);
    await expect(
      page.getByText('Cash on delivery is not available. All orders are paid online.'),
    ).toBeVisible();
    await expect(page.getByText('Pay securely with Razorpay')).toBeVisible();
  });

  test('CHK-15 paying while offline shows "We could not reach the shop..."', async ({
    page,
    context,
    checkout,
  }) => {
    await addToBag(page, forest.id);
    await checkout.goto();
    await checkout.fill(GUEST);
    await checkout.terms.check();

    await context.setOffline(true);
    await checkout.pay.click();

    await expect(checkout.paymentFailure(PAYMENT_MESSAGES.offline)).toBeVisible();
    await expect(checkout.paymentSection).toBeFocused();
    await context.setOffline(false);
    await expect(checkout.pay).toBeEnabled();
  });

  test('CHK-16 a rate-limited checkout shows "Please wait a few minutes and try again."', async ({
    page,
    checkout,
    mock,
    razorpay,
  }) => {
    // Only this test's client IP is at the limit, so it can run next to the others.
    await addToBag(page, forest.id);
    await mock.exhaustRateLimit('checkout');
    await checkout.goto();
    await checkout.fill(GUEST);

    await checkout.agreeAndPay();

    await expect(checkout.paymentFailure(PAYMENT_MESSAGES.rateLimited)).toBeVisible();
    expect(razorpay.opens).toHaveLength(0);
  });

  test(
    'CHK-17 on a phone the order summary opens from "Show order summary ({n} items)"',
    { tag: '@mobile' },
    async ({ page, checkout }) => {
      await addToBag(page, forest.id, 2);
      await checkout.goto();

      await expect(checkout.summaryToggle).toContainText('Show order summary (2 items)');
      await expect(checkout.summaryToggle).toContainText(rupees(paise(tote.price) * 2));
      await expect(checkout.summaryToggle).toHaveAttribute('aria-expanded', 'false');

      await checkout.summaryToggle.click();
      await expect(checkout.summaryToggle).toHaveAttribute('aria-expanded', 'true');
      await expect(checkout.summaryToggle).toContainText('Hide order summary');
      await expect(page.locator('#co-summary-list')).toContainText(`2 × ${tote.name}, ${forest.name}`);
    },
  );
});
