import { expect, test } from '../../fixtures/test.ts';
import {
  available,
  COLOURS,
  featured,
  LISTED_PRODUCTS,
  names,
  PRICE_BUCKETS,
  withColour,
} from '../../support/catalogue.ts';

const olive = COLOURS.olive.name;
const under3000 = PRICE_BUCKETS[0];

test.describe('Shop filters', () => {
  test('SHOP-05 filters update the URL in a fixed order and show a "Remove filter" chip', async ({
    page,
    shop,
  }) => {
    await shop.goto();

    // The options are controlled by the URL: they change once the new page arrives, so click, then assert.
    // Price first, then colour: the URL still lists colour before price (src/lib/catalog/filters.ts).
    await shop.option(shop.filters, under3000.label).click();
    await expect(page).toHaveURL(`/shop?price=${under3000.id}`);
    await shop.option(shop.filters, olive).click();
    await expect(page).toHaveURL(`/shop?colour=olive&price=${under3000.id}`);

    await expect(shop.option(shop.filters, olive)).toBeChecked();
    await expect(shop.option(shop.filters, under3000.label)).toBeChecked();
    await expect(shop.removeChip(olive)).toBeVisible();
    await expect(shop.removeChip(under3000.label)).toBeVisible();
    const expected = featured(withColour('olive').filter((p) => under3000.test(p.price)));
    await expect(shop.cardNames).toHaveText(names(expected));
  });

  test('SHOP-06 "Clear all" removes every filter and keeps the sort', async ({ page, shop }) => {
    await shop.goto(`/shop?colour=olive&price=${under3000.id}&stock=in&sort=price-asc`);
    await expect(shop.activeFilters.getByRole('button', { name: /^Remove filter: / })).toHaveCount(3);

    await shop.clearAll.click();

    await expect(page).toHaveURL('/shop?sort=price-asc');
    await expect(shop.activeFilters).toHaveCount(0);
    await expect(shop.showing).toHaveText(`Showing 6 of ${LISTED_PRODUCTS.length}`);
  });

  test('SHOP-19 the Material filter is hidden while every bag has the same material', async ({ shop }) => {
    await shop.goto('/shop');

    await expect(shop.filters.getByText('Colour', { exact: true })).toBeVisible();
    await expect(shop.filters.getByText('Material', { exact: true })).toHaveCount(0);
  });

  for (const bucket of PRICE_BUCKETS) {
    test(`SHOP-07 the price filter "${bucket.label}" shows only bags in that range`, async ({ shop }) => {
      const expected = featured(LISTED_PRODUCTS.filter((p) => bucket.test(p.price)));
      // page=3 shows up to 18, so the whole bucket is on screen.
      await shop.goto(`/shop?price=${bucket.id}&page=3`);

      await expect(shop.cardNames).toHaveText(names(expected));
      await expect(shop.showing).toHaveText(`Showing ${expected.length} of ${expected.length}`);
      await expect(shop.option(shop.filters, bucket.label)).toBeChecked();
    });
  }

  test('SHOP-08 "In stock only" hides bags with every colour sold out', async ({ page, shop }) => {
    const soldOut = LISTED_PRODUCTS.filter((p) => !available(p));
    expect(soldOut.length, 'the fixtures need a fully sold-out bag').toBeGreaterThan(0);
    await shop.goto('/shop?page=3');
    for (const p of soldOut) await expect(shop.card(p.name)).toBeVisible();

    await shop.option(shop.filters, 'In stock only').click();

    // Changing a filter goes back to the first page.
    await expect(page).toHaveURL('/shop?stock=in');
    await expect(shop.option(shop.filters, 'In stock only')).toBeChecked();
    await expect(shop.removeChip('In stock')).toBeVisible();
    const inStock = LISTED_PRODUCTS.filter(available);
    await expect(shop.showing).toHaveText(`Showing 6 of ${inStock.length}`);
    await shop.goto('/shop?stock=in&page=3');
    await expect(shop.cardNames).toHaveText(names(featured(inStock)));
  });

  test('SHOP-11 filters with no match show "No bags match these filters" and "Clear all filters"', async ({
    page,
    shop,
  }) => {
    // Indigo exists only on a bag under ₹3,000.
    await shop.goto('/shop?colour=indigo&price=over-4000');

    await expect(page.getByRole('heading', { name: 'No bags match these filters' })).toBeVisible();
    await expect(
      page.getByText(
        'Nothing in the collection fits every filter you picked. Remove one or two, or start again.',
      ),
    ).toBeVisible();
    // Instead of results: up to 3 bags in stock, in featured order (src/server/catalog.ts getSuggestions).
    await expect(page.getByRole('heading', { name: 'Customers often start with' })).toBeVisible();
    await expect(shop.cardNames).toHaveText(names(featured(LISTED_PRODUCTS.filter(available)).slice(0, 3)));
    await expect(shop.showing).toHaveCount(0);

    await page.getByRole('link', { name: 'Clear all filters' }).click();
    await expect(page).toHaveURL('/shop');
    await expect(shop.cards).toHaveCount(6);
  });

  test(
    'SHOP-12 on a phone the filter drawer applies a filter and shows "Show {N} bags"',
    { tag: '@mobile' },
    async ({ page, shop }) => {
      const expected = withColour('olive');
      await shop.goto();
      await expect(shop.filters).toBeHidden();

      await shop.filtersButton.click();
      await expect(shop.filterDrawer).toBeVisible();
      await shop.option(shop.filterDrawer, olive).click();

      await expect(page).toHaveURL('/shop?colour=olive');
      await expect(shop.option(shop.filterDrawer, olive)).toBeChecked();
      const show = shop.filterDrawer.getByRole('button', { name: `Show ${expected.length} bags` });
      await expect(show).toBeVisible();
      await show.click();

      await expect(shop.filterDrawer).toBeHidden();
      await expect(shop.removeChip(olive)).toBeVisible();
      await expect(shop.cardNames).toHaveText(names(featured(expected)).slice(0, 6));
    },
  );
});
