import { expect, test } from '../../fixtures/test.ts';
import { productBySlug, variation } from '../../support/catalogue.ts';
import { paise, rupees } from '../../support/money.ts';
import { addToBag } from '../../support/shortcuts.ts';
import { BAG_MESSAGES } from '../../support/test-data.ts';

const tote = productBySlug('forest-weave-tote');
const forest = variation(tote.slug, 'forest');

test.describe('Bag page', () => {
  test('BAG-06 "Save for later" moves the line to the wishlist with its toast', async ({
    page,
    bagPage,
    toasts,
  }) => {
    await addToBag(page, forest.id);
    await bagPage.goto();
    await expect(bagPage.line(tote.name)).toBeVisible();

    await bagPage.saveForLater(tote.name, forest.name).click();

    const toast = toasts.withText(BAG_MESSAGES.savedToWishlist(tote.name));
    await expect(toast).toBeVisible();
    await expect(toast.getByRole('button', { name: 'View' })).toBeVisible();
    await expect(bagPage.line(tote.name)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Your bag is empty' })).toBeVisible();

    // A guest's wishlist lives in this browser (src/lib/wishlist/items.ts).
    const saved = await page.evaluate(() => window.localStorage.getItem('pk_wishlist'));
    expect(JSON.parse(saved ?? '[]')).toEqual([
      expect.objectContaining({ productId: tote.id, itemId: forest.id }),
    ]);
  });

  test('BAG-11 delivery is always "Free" and amounts use Indian grouping (₹1,23,456)', async ({
    page,
    bagPage,
  }) => {
    const rucksack = productBySlug('himal-rucksack');
    const satchel = productBySlug('canvas-satchel');
    const lines = [
      { product: rucksack, id: variation(rucksack.slug, 'forest').id, qty: 10 },
      { product: rucksack, id: variation(rucksack.slug, 'sand').id, qty: 10 },
      { product: satchel, id: variation(satchel.slug, 'tobacco').id, qty: 8 },
    ];
    for (const l of lines) await addToBag(page, l.id, l.qty);
    const total = lines.reduce((n, l) => n + paise(l.product.price) * l.qty, 0);
    expect(total, 'the bag must pass one lakh rupees').toBeGreaterThan(paise(100_000));

    await bagPage.goto();

    await expect(bagPage.total('Subtotal')).toHaveText(rupees(total));
    await expect(bagPage.total('Delivery')).toHaveText('Free');
    await expect(bagPage.total('Total')).toHaveText(rupees(total));
    await expect(bagPage.total('Total')).toHaveText(/^₹\d{1,2},\d{2},\d{3}$/);
    await expect(bagPage.line(satchel.name)).toContainText(rupees(paise(satchel.price) * 8));
  });
});
