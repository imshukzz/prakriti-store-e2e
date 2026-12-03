import { expect, test } from '../../fixtures/test.ts';
import { LISTED_PRODUCTS } from '../../mock-wp/fixtures/catalogue.ts';

/** "Featured" is WooCommerce's menu order. */
const featured = [...LISTED_PRODUCTS].sort((a, b) => a.menuOrder - b.menuOrder);

test.describe('Shop listing', () => {
  test(
    'SHOP-01 /shop shows "All bags", the first 6 bags in featured order and "Showing 6 of {total}"',
    {
      tag: '@smoke',
    },
    async ({ shop }) => {
      await shop.goto();

      await expect(shop.heading).toHaveText('All bags');
      await expect(shop.cards).toHaveCount(6);
      await expect(shop.cards.getByRole('link')).toHaveText(featured.slice(0, 6).map((p) => p.name));
      await expect(shop.showing).toHaveText(`Showing 6 of ${LISTED_PRODUCTS.length}`);
      await expect(shop.loadMore).toBeVisible();
    },
  );
});
