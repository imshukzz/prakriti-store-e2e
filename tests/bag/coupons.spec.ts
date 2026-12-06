import { expect, test } from '../../fixtures/test.ts';
import { COUPONS } from '../../mock-wp/fixtures/coupons.ts';
import { productBySlug, variation } from '../../support/catalogue.ts';
import { paise, rupees } from '../../support/money.ts';
import { addToBag, bffPost } from '../../support/shortcuts.ts';
import { COUPON_MESSAGES } from '../../support/test-data.ts';

const tote = productBySlug('forest-weave-tote');
const forest = variation(tote.slug, 'forest');
const coupon = (code: string) => COUPONS.find((c) => c.code === code.toLowerCase())!;

test.describe('Discount codes on the bag page', () => {
  const rejected = [
    { what: 'an empty code', code: '', message: COUPON_MESSAGES.empty },
    { what: 'an unknown code', code: 'NOPE2026', message: COUPON_MESSAGES.notFound },
    { what: 'an expired code', code: 'OLD2025', message: COUPON_MESSAGES.expired },
  ];
  for (const { what, code, message } of rejected) {
    test(`BAG-07 ${what} shows "${message}"`, async ({ page, bagPage }) => {
      await addToBag(page, forest.id);
      await bagPage.goto();

      await bagPage.applyCode(code);

      await expect(bagPage.codeError).toHaveText(message);
      await expect(bagPage.codeError).toHaveRole('alert');
      await expect(bagPage.codeInput).toHaveAttribute('aria-invalid', 'true');
      await expect(bagPage.total('Total')).toHaveText(rupees(paise(tote.price)));
    });
  }

  test('BAG-08 a minimum-spend code names the minimum and how much to add', async ({ page, bagPage }) => {
    const big = coupon('BIG5000');
    await addToBag(page, forest.id);
    await bagPage.goto();

    await bagPage.applyCode('BIG5000');

    const subtotal = paise(tote.price);
    await expect(bagPage.codeError).toHaveText(
      COUPON_MESSAGES.minimum(rupees(big.minimumAmount!), rupees(big.minimumAmount! - subtotal)),
    );
  });

  test('BAG-09 a valid code shows "Discount ({CODE})" with a real minus sign and the new total', async ({
    page,
    bagPage,
  }) => {
    const welcome = coupon('WELCOME10');
    await addToBag(page, forest.id, 2);
    await bagPage.goto();

    await bagPage.applyCode('welcome10');

    const subtotal = paise(tote.price) * 2;
    const discount = Math.round((subtotal * welcome.amount) / 100);
    await expect(bagPage.appliedCode(`WELCOME10 applied. ${welcome.description}.`)).toBeVisible();
    await expect(bagPage.total('Discount (WELCOME10)')).toHaveText(rupees(-discount));
    await expect(bagPage.total('Discount (WELCOME10)')).toHaveText(/^−₹/);
    await expect(bagPage.total('Total')).toHaveText(rupees(subtotal - discount));
  });

  test('BAG-10 removing the code takes the discount off and restores the total', async ({
    page,
    bagPage,
  }) => {
    await addToBag(page, forest.id, 2);
    await bagPage.goto();
    await bagPage.applyCode('FLAT500');
    await expect(bagPage.total('Discount (FLAT500)')).toHaveText(rupees(-50_000));

    await bagPage.removeCode().click();

    await expect(bagPage.total('Discount (FLAT500)')).toHaveCount(0);
    await expect(bagPage.total('Total')).toHaveText(rupees(paise(tote.price) * 2));
    await expect(bagPage.codeInput).toBeVisible();
  });

  test('BAG-16 the 11th try in 10 minutes answers like an unknown code, even for a valid one', async ({
    page,
    bagPage,
  }) => {
    // prakriti-headless counts every try per cart and per IP, before WooCommerce looks at the code, and
    // answers the 11th with the "not found" wording and HTTP 400, not 429 (includes/cart.php). See NOTES.md.
    await addToBag(page, forest.id);
    for (let i = 1; i <= 10; i++) {
      const res = await bffPost(page, '/api/cart/coupons', { code: `NOPE${i}` });
      expect(res.status(), `try ${i}`).toBe(400);
    }
    await bagPage.goto();

    const reply = page.waitForResponse((r) => r.url().endsWith('/api/cart/coupons'));
    await bagPage.applyCode('WELCOME10');

    expect((await reply).status()).toBe(400);
    await expect(bagPage.codeError).toHaveText(COUPON_MESSAGES.notFound);
    await expect(bagPage.total('Total')).toHaveText(rupees(paise(tote.price)));
  });
});
