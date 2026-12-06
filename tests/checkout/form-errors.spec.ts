import { expect, test } from '../../fixtures/test.ts';
import { productBySlug, variation } from '../../support/catalogue.ts';
import { addToBag } from '../../support/shortcuts.ts';
import {
  CHECKOUT_LABELS as L,
  CHECKOUT_MESSAGES as M,
  errorSummaryTitle,
  GUEST,
} from '../../support/test-data.ts';

const tote = productBySlug('forest-weave-tote');
const forest = variation(tote.slug, 'forest');

test.describe('Checkout form rules', () => {
  test.beforeEach(async ({ page, checkout }) => {
    await addToBag(page, forest.id);
    await checkout.goto();
  });

  test(
    'CHK-02 submitting the empty form shows "Check 9 fields to continue" with one link per field',
    { tag: '@smoke' },
    async ({ checkout, mock }) => {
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

  test('CHK-03 a summary link moves focus to its field', async ({ checkout }) => {
    await checkout.pay.click();

    await checkout.errorLink('pin').click();
    await expect(checkout.field('pin')).toBeFocused();

    await checkout.errorLink('state').click();
    await expect(checkout.field('state')).toBeFocused();
  });

  /*
   * The mobile field shows a fixed "+91", keeps digits only, at most 10, and allows 11 characters
   * (CheckoutPage.tsx). src/lib/checkout/form.ts says a leading 91 "typed as +91 or pasted" is dropped.
   */
  const mobiles = [
    { input: '', shown: '', error: M.mobileEmpty, why: 'empty' },
    { input: '987654321', shown: '987654321', error: M.mobile, why: '9 digits' },
    { input: '5876543210', shown: '5876543210', error: M.mobile, why: 'starts with 5' },
    { input: '98a76b54c32d10', shown: '9876543210', error: null, why: 'letters mixed in' },
    { input: '98765 43210', shown: '9876543210', error: null, why: 'typed with a space' },
    // BUG-006: both become 9198765432. Remove `bug` once the storefront is fixed.
    { input: '+91 98765 43210', shown: '9876543210', error: null, why: 'typed with +91', bug: 'BUG-006' },
    { input: '919876543210', shown: '9876543210', error: null, why: 'typed with 91', bug: 'BUG-006' },
  ];
  for (const m of mobiles) {
    test(`CHK-04 mobile ${m.why} (${JSON.stringify(m.input)}): ${m.error ? `"${m.error}"` : 'accepted'}`, async ({
      checkout,
    }) => {
      await checkout.field('mobile').pressSequentially(m.input);
      await checkout.pay.click();
      await expect(checkout.errorSummary).toBeVisible();

      // Set here, not at the top, so a failure in the steps above still fails the test.
      test.fail(Boolean(m.bug), `${m.bug} in BUGS.md`);
      await expect(checkout.field('mobile')).toHaveValue(m.shown);
      if (m.error) {
        await expect(checkout.fieldError('mobile')).toHaveText(m.error);
        await expect(checkout.field('mobile')).toHaveAttribute('aria-invalid', 'true');
      } else {
        await expect(checkout.errorSummary).toBeVisible();
        await expect(checkout.fieldError('mobile')).toHaveCount(0);
        await expect(checkout.errorLink('mobile')).toHaveCount(0);
      }
    });
  }

  const pins = [
    { input: '', shown: '', error: M.pinEmpty, why: 'empty' },
    { input: '41100', shown: '41100', error: M.pin, why: '5 digits' },
    { input: '011001', shown: '011001', error: M.pin, why: 'starts with 0' },
    { input: 'abcdef', shown: '', error: M.pinEmpty, why: 'letters only' },
    { input: '411 001', shown: '411001', error: null, why: 'typed with a space' },
    { input: '411001', shown: '411001', error: null, why: 'valid' },
  ];
  for (const p of pins) {
    test(`CHK-05 PIN ${p.why} (${JSON.stringify(p.input)}): ${p.error ? `"${p.error}"` : 'accepted'}`, async ({
      checkout,
    }) => {
      await checkout.field('pin').pressSequentially(p.input);
      await checkout.pay.click();

      await expect(checkout.field('pin')).toHaveValue(p.shown);
      if (p.error) {
        await expect(checkout.fieldError('pin')).toHaveText(p.error);
      } else {
        await expect(checkout.errorSummary).toBeVisible();
        await expect(checkout.fieldError('pin')).toHaveCount(0);
      }
    });
  }

  const others = [
    { field: 'email', input: 'asha@', error: M.email, why: 'email without a domain' },
    { field: 'email', input: 'asha.example.com', error: M.email, why: 'email without @' },
    { field: 'name', input: 'A'.repeat(121), error: M.tooLong, why: 'name over 120 characters' },
    { field: 'name', input: '   ', error: M.name, why: 'name of spaces only' },
    { field: 'house', input: '   ', error: M.house, why: 'flat or house of spaces only' },
    { field: 'area', input: '   ', error: M.area, why: 'area of spaces only' },
    { field: 'city', input: '   ', error: M.city, why: 'city of spaces only' },
  ] as const;
  for (const o of others) {
    test(`CHK-06 ${o.why}: "${o.error}"`, async ({ checkout }) => {
      await checkout.field(o.field).fill(o.input);
      await checkout.pay.click();

      await expect(checkout.fieldError(o.field)).toHaveText(o.error);
      await expect(checkout.errorLink(o.field)).toHaveText(`${L[o.field]}: ${o.error}`);
    });
  }

  test(`CHK-06 no state chosen: "${M.state}"`, async ({ checkout }) => {
    await expect(checkout.field('state')).toHaveValue('');
    await checkout.pay.click();

    await expect(checkout.fieldError('state')).toHaveText(M.state);
  });

  test('CHK-07 landmark is optional but refuses more than 120 characters', async ({ page, checkout }) => {
    await expect(page.getByText(`${L.landmark} (optional)`)).toBeVisible();

    await checkout.field('landmark').fill('L'.repeat(120));
    await checkout.pay.click();
    await expect(checkout.fieldError('landmark')).toHaveCount(0);

    await checkout.field('landmark').fill('L'.repeat(121));
    await expect(checkout.fieldError('landmark')).toHaveText(M.tooLong);
  });

  test('CHK-08 errors appear only after the first submit, then follow the typing', async ({ checkout }) => {
    await checkout.field('pin').pressSequentially('123');
    await expect(checkout.fieldError('pin')).toHaveCount(0);
    await expect(checkout.errorSummary).toHaveCount(0);

    await checkout.pay.click();
    await expect(checkout.fieldError('pin')).toHaveText(M.pin);

    // No second submit: the message goes as soon as the PIN is right.
    await checkout.field('pin').fill('411001');
    await expect(checkout.field('pin')).toHaveValue('411001');
    await expect(checkout.fieldError('pin')).toHaveCount(0);
    await expect(checkout.errorLink('pin')).toHaveCount(0);
  });

  test('CHK-09 an unticked terms box blocks the order: "Agree to the terms to place your order."', async ({
    checkout,
    mock,
  }) => {
    await checkout.fill(GUEST);
    await checkout.pay.click();

    await expect(checkout.errorSummary.getByText(errorSummaryTitle(1))).toBeVisible();
    await expect(checkout.errorSummary.getByRole('link')).toHaveText([`${L.terms}: ${M.terms}`]);
    await expect(checkout.page.locator('#co-terms-error')).toHaveText(M.terms);
    await expect(checkout.terms).toHaveAttribute('aria-invalid', 'true');
    const checkouts = (await mock.calls('/wc/store/v1/checkout')).filter((c) => c.method === 'POST');
    expect(checkouts).toHaveLength(0);
  });
});
