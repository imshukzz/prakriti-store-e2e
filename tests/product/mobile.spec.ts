import { expect, test } from '../../fixtures/test.ts';
import { productBySlug } from '../../support/catalogue.ts';

const tote = productBySlug('forest-weave-tote');

test.describe('Product page on a phone', () => {
  test(
    'PDP-13 the sticky "Add to bag" bar adds the colour on screen',
    { tag: '@mobile' },
    async ({ page, product, bag }) => {
      await product.goto(tote.slug);
      await product.colour('Olive').click();
      await expect(product.stickyAdd).toBeHidden();

      // The bar shows once the buy row has scrolled above the screen (and the footer is not in view).
      await page.locator('#pdp-buy').evaluate((row) => {
        window.scrollTo({
          top: window.scrollY + row.getBoundingClientRect().bottom + 40,
          behavior: 'instant',
        });
      });
      await expect(product.stickyBar).toContainText('Olive');
      expect((await product.add(product.stickyAdd)).ok()).toBe(true);

      await expect(bag.dialog).toBeVisible();
      await expect(bag.line(tote.name)).toContainText('Olive');
      await expect(bag.quantityOf(tote.name)).toHaveText('1');
    },
  );
});
