import { expect, test } from '../../fixtures/test.ts';
import { productBySlug } from '../../mock-wp/fixtures/catalogue.ts';
import { bagButtonName } from '../../support/test-data.ts';

const tote = productBySlug('forest-weave-tote');

test.describe('Bag count in the header', () => {
  test(
    'BAG-01 the header bag button reads "Bag, 1 item" after one add and "Bag, 2 items" after another',
    {
      tag: '@smoke',
    },
    async ({ header, product, bag }) => {
      await product.goto(tote.slug);
      await expect(header.bagButton).toHaveAccessibleName(bagButtonName(0));

      expect((await product.add()).ok()).toBe(true);
      await expect(bag.dialog).toBeVisible();
      await bag.close.click();
      await expect(header.bagButton).toHaveAccessibleName(bagButtonName(1));

      await product.colour('Olive').click();
      expect((await product.add()).ok()).toBe(true);
      await expect(bag.title).toHaveText('Your bag (2)');
      await bag.close.click();
      await expect(header.bagButton).toHaveAccessibleName(bagButtonName(2));
    },
  );
});
