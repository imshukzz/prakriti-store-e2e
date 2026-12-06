import { expect, test } from '../../fixtures/test.ts';
import { productBySlug, variation } from '../../support/catalogue.ts';
import { paise, rupees } from '../../support/money.ts';
import { addToBag } from '../../support/shortcuts.ts';
import { BAG_MESSAGES } from '../../support/test-data.ts';

/*
 * These change stock and prices in the fake WordPress, which every test shares, so they run in the
 * "serial" project: one at a time, after the parallel projects. Each puts the fixtures back afterwards.
 */
const tote = productBySlug('forest-weave-tote');
const forest = variation(tote.slug, 'forest');

test.describe('Changes since a bag was filled', { tag: '@serial' }, () => {
  test.afterEach(async ({ mock }) => {
    await mock.reset();
  });

  test('BAG-04 raising a line above the stock left shows "Only {max} of this colour available."', async ({
    page,
    bagPage,
    mock,
    toasts,
  }) => {
    await addToBag(page, forest.id);
    await bagPage.goto();
    await expect(bagPage.increase(tote.name)).toBeEnabled();

    // Stock drops while the page is open: the + button still allows 10.
    await mock.setStock(forest.id, 1);
    await bagPage.increase(tote.name).click();

    await expect(toasts.withText(BAG_MESSAGES.quantityCapped(1))).toBeVisible();
    await expect(bagPage.quantityOf(tote.name)).toHaveText('1');
  });

  test('BAG-12 a price change since adding shows "The price of {name} in {colour} changed..." once', async ({
    page,
    bagPage,
    mock,
  }) => {
    const before = paise(tote.price);
    const after = before + 30_000;
    await addToBag(page, forest.id);
    await mock.setPrice(forest.id, after);

    await bagPage.goto();
    const notice = bagPage.notice(
      BAG_MESSAGES.priceChanged(tote.name, forest.name, rupees(before), rupees(after)),
    );
    await expect(notice).toBeVisible();
    await expect(bagPage.total('Total')).toHaveText(rupees(after));

    // The bag acknowledged it (POST /cart/extensions), so the next visit is quiet.
    await page.reload();
    await expect(bagPage.line(tote.name)).toBeVisible();
    await expect(notice).toHaveCount(0);
  });

  test('BAG-13 a stock drop since adding lowers the line and says so', async ({ page, bagPage, mock }) => {
    await addToBag(page, forest.id, 5);
    await mock.setStock(forest.id, 3);

    await bagPage.goto();

    await expect(bagPage.notice(BAG_MESSAGES.lowered(3, tote.name, forest.name))).toBeVisible();
    await expect(bagPage.quantityOf(tote.name)).toHaveText('3');
    await expect(bagPage.total('Total')).toHaveText(rupees(paise(tote.price) * 3));
  });

  test('BAG-14 a colour that sold out since adding is removed with a message', async ({
    page,
    bagPage,
    mock,
  }) => {
    await addToBag(page, forest.id);
    await mock.setStock(forest.id, 0);

    await bagPage.goto();

    await expect(bagPage.notice(BAG_MESSAGES.soldOutRemoved(tote.name, forest.name))).toBeVisible();
    await expect(bagPage.line(tote.name)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Your bag is empty' })).toBeVisible();
  });
});
