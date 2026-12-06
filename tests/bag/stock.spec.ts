import { expect, test } from '../../fixtures/test.ts';
import { productBySlug, variation } from '../../support/catalogue.ts';
import { addToBag } from '../../support/shortcuts.ts';
import { BAG_MESSAGES } from '../../support/test-data.ts';

test.describe('Bag and stock', () => {
  test('BAG-17 adding more than the stock left fills the line to the stock and says so', async ({
    product,
    bag,
    toasts,
  }) => {
    // Everyday Weave Tote in Olive has 2 left.
    const everyday = productBySlug('everyday-weave-tote');
    const olive = variation(everyday.slug, 'olive');
    expect(olive.stock).toBe(2);
    await product.goto(everyday.slug, 'olive');
    await product.setQuantity(2);
    expect((await product.add()).ok()).toBe(true);
    await expect(bag.title).toHaveText('Your bag (2)');
    await bag.close.click();

    expect((await product.add()).ok()).toBe(true);

    await expect(toasts.withText(BAG_MESSAGES.addCapped(2))).toBeVisible();
    await expect(bag.title).toHaveText('Your bag (2)');
    await expect(bag.line(everyday.name)).toContainText('Only 2 left');
  });

  test('BAG-18 a pre-order line does not claim "Only 0 left"', async ({ page, bagPage }) => {
    const bigHaul = productBySlug('big-haul-tote');
    const slate = variation(bigHaul.slug, 'slate');
    expect(slate).toMatchObject({ stock: 0, backorders: true });
    await addToBag(page, slate.id);

    await bagPage.goto();
    const line = bagPage.line(bigHaul.name);
    await expect(line).toBeVisible();

    // BUG-003 in BUGS.md: WooCommerce reports low_stock_remaining 0 for a backorder line, and the storefront
    // prints it. Remove test.fail() once the storefront is fixed. It sits here so a setup failure still fails.
    test.fail();
    expect(await line.textContent()).not.toContain('Only 0 left');
  });
});
