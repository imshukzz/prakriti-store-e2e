import { expect, test } from '../../fixtures/test.ts';
import { CATEGORIES } from '../../mock-wp/fixtures/catalogue.ts';
import { byPrice, featured, LISTED_PRODUCTS, names } from '../../support/catalogue.ts';
import { NOT_FOUND_HEADING } from '../../support/test-data.ts';

const total = LISTED_PRODUCTS.length;

test.describe('Shop listing', () => {
  test(
    'SHOP-01 /shop shows "All bags", the first 6 bags in featured order and "Showing 6 of {total}"',
    { tag: '@smoke' },
    async ({ shop }) => {
      await shop.goto();

      await expect(shop.heading).toHaveText('All bags');
      await expect(shop.cards).toHaveCount(6);
      await expect(shop.cardNames).toHaveText(names(featured().slice(0, 6)));
      await expect(shop.showing).toHaveText(`Showing 6 of ${total}`);
      await expect(shop.loadMore).toBeVisible();
    },
  );

  test('SHOP-02 "Load more bags" adds the next 6, sets page=2 and moves focus to the first new card', async ({
    page,
    shop,
  }) => {
    await shop.goto();
    await shop.loadMore.click();

    await expect(page).toHaveURL('/shop?page=2');
    await expect(shop.cards).toHaveCount(12);
    await expect(shop.cardNames).toHaveText(names(featured().slice(0, 12)));
    await expect(shop.showing).toHaveText(`Showing 12 of ${total}`);
    await expect(shop.cardNames.nth(6)).toBeFocused();
  });

  test('SHOP-03 the header link "Totes" opens /shop/totes with the category name as the heading', async ({
    page,
    shop,
  }) => {
    const totes = CATEGORIES.find((c) => c.slug === 'totes')!;
    await shop.goto();
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Totes', exact: true })
      .click();

    await expect(page).toHaveURL('/shop/totes');
    await expect(shop.heading).toHaveText(totes.name);
    const inTotes = featured(LISTED_PRODUCTS.filter((p) => p.category === 'totes'));
    await expect(shop.showing).toHaveText(`Showing ${Math.min(6, inTotes.length)} of ${inTotes.length}`);
  });

  test('SHOP-04 an unknown category slug answers HTTP 404 with "We cannot find that page"', async ({
    page,
  }) => {
    const response = await page.goto('/shop/no-such-category');

    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(NOT_FOUND_HEADING);
  });

  test('SHOP-18 /shop/uncategorized, a category the shop hides, answers HTTP 404 like any unknown one', async ({
    page,
  }) => {
    const response = await page.goto('/shop/uncategorized');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(NOT_FOUND_HEADING);

    // BUG-004 in BUGS.md: the page shows "We cannot find that page" but the status is 200. Remove test.fail()
    // once fixed. It sits here so a failure above still fails the test.
    test.fail();
    expect(response?.status()).toBe(404);
  });

  for (const [label, value, dir] of [
    ['Price, low to high', 'price-asc', 'asc'],
    ['Price, high to low', 'price-desc', 'desc'],
  ] as const) {
    test(`SHOP-09 sorting "${label}" orders the bags by price`, async ({ page, shop }) => {
      await shop.goto();
      await shop.sort.selectOption({ label });

      await expect(page).toHaveURL(`/shop?sort=${value}`);
      await expect(shop.cardNames).toHaveText(names(byPrice(dir).slice(0, 6)));
    });
  }

  test('SHOP-10 bad URL values are dropped: ?price=cheap&page=99 shows the whole shop without an error', async ({
    page,
    shop,
  }) => {
    const response = await page.goto('/shop?price=cheap&page=99');

    expect(response?.status()).toBe(200);
    await expect(shop.heading).toHaveText('All bags');
    // page is held to its maximum (16 x 6), so every bag shows; the unknown price bucket is ignored.
    await expect(shop.cards).toHaveCount(total);
    await expect(shop.showing).toHaveText(`Showing ${total} of ${total}`);
    await expect(shop.activeFilters).toHaveCount(0);
  });
});
