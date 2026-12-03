import { expect, test } from '../../fixtures/test.ts';
import { productBySlug } from '../../mock-wp/fixtures/catalogue.ts';
import { addToBag } from '../../support/shortcuts.ts';
import { CHECKOUT_LABELS as L, CHECKOUT_MESSAGES as M, errorSummaryTitle } from '../../support/test-data.ts';

const tote = productBySlug('forest-hemp-tote');

test.describe('Checkout form errors', () => {
  test.beforeEach(async ({ page }) => {
    await addToBag(page, tote.variations[0]!.id);
  });

  test(
    'CHK-02 submitting the empty form shows "Check 9 fields to continue" with one link per field',
    {
      tag: '@smoke',
    },
    async ({ checkout, mock }) => {
      await checkout.goto();
      await checkout.pay.click();

      await expect(checkout.errorSummary).toHaveRole('alert');
      await expect(checkout.errorSummary).toBeFocused();
      await expect(checkout.errorSummary.getByText(errorSummaryTitle(9))).toBeVisible();
      await expect(checkout.errorSummary.getByRole('link')).toHaveText([
        `${L.name}: ${M.name}`,
        `${L.mobile}: ${M.mobileEmpty}`,
        `${L.email}: ${M.email}`,
        `${L.pin}: ${M.pinEmpty}`,
        `${L.house}: ${M.house}`,
        `${L.area}: ${M.area}`,
        `${L.city}: ${M.city}`,
        `${L.state}: ${M.state}`,
        `${L.terms}: ${M.terms}`,
      ]);

      // The page stopped before the BFF: WordPress never saw a checkout.
      const checkouts = (await mock.calls('/wc/store/v1/checkout')).filter((c) => c.method === 'POST');
      expect(checkouts).toHaveLength(0);
    },
  );
});
