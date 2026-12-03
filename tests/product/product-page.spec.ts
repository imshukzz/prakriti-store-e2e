import { expect, test } from '../../fixtures/test.ts';
import { productBySlug } from '../../mock-wp/fixtures/catalogue.ts';
import { paise, rupees } from '../../support/money.ts';
import { pageTitle } from '../../support/test-data.ts';

const tote = productBySlug('forest-hemp-tote');

test.describe('Product page', () => {
  test(
    'PDP-01 the heading is the bag name and the tab title is "{name} · Prakriti"',
    { tag: '@smoke' },
    async ({ page, product }) => {
      await product.goto(tote.slug);

      await expect(product.heading).toHaveText(tote.name);
      await expect(page).toHaveTitle(pageTitle(tote.name));
    },
  );

  test(
    'PDP-07 the Add button shows price x quantity and opens the bag drawer',
    { tag: '@smoke' },
    async ({ product, bag }) => {
      await product.goto(tote.slug);
      await expect(product.addToBag).toHaveText(`Add to bag, ${rupees(paise(tote.price))}`);

      await product.setQuantity(2);
      await expect(product.addToBag).toHaveText(`Add to bag, ${rupees(paise(tote.price) * 2)}`);

      await product.addToBag.click();
      await expect(bag.dialog).toBeVisible();
      await expect(bag.title).toHaveText('Your bag (2)');
      await expect(bag.dialog.getByRole('group', { name: `Quantity for ${tote.name}` })).toContainText('2');
    },
  );
});
