import { expect, test } from '../../fixtures/test.ts';
import { productBySlug, variation } from '../../support/catalogue.ts';
import { addToBag } from '../../support/shortcuts.ts';
import { BAG_MESSAGES } from '../../support/test-data.ts';

const tote = productBySlug('forest-weave-tote');
const forest = variation(tote.slug, 'forest');

test.describe('Bag drawer', () => {
  test('BAG-02 an empty bag: the drawer and the bag page say so', async ({ page, header, bag }) => {
    await page.goto('/shop');
    await header.bagButton.click();

    await expect(bag.dialog.getByRole('heading', { name: 'Your bag is empty' })).toBeVisible();
    await expect(bag.dialog.getByText('Bags you add will wait here while you keep browsing.')).toBeVisible();
    await expect(bag.dialog.getByRole('link', { name: 'Shop the collection' })).toBeVisible();
    await bag.close.click();

    await page.goto('/cart');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your bag');
    await expect(page.getByText('Nothing here yet.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your bag is empty' })).toBeVisible();
    await expect(
      page.getByText('When you add a bag, it will wait here until you are ready to check out.'),
    ).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: 'Shop the collection' })).toBeVisible();
  });

  test('BAG-03 the stepper raises and lowers a line; at 1 the minus button is "Remove {name}"', async ({
    product,
    bag,
  }) => {
    await product.goto(tote.slug);
    expect((await product.add()).ok()).toBe(true);
    await expect(bag.quantityOf(tote.name)).toHaveText('1');
    await expect(bag.decrease(tote.name)).toHaveAccessibleName(`Remove ${tote.name}`);

    await bag.increase(tote.name).click();
    await expect(bag.quantityOf(tote.name)).toHaveText('2');
    await expect(bag.title).toHaveText('Your bag (2)');
    await expect(bag.decrease(tote.name)).toHaveAccessibleName(`Decrease quantity of ${tote.name}`);

    await bag.decrease(tote.name).click();
    await expect(bag.quantityOf(tote.name)).toHaveText('1');
    await expect(bag.decrease(tote.name)).toHaveAccessibleName(`Remove ${tote.name}`);

    await bag.decrease(tote.name).click();
    await expect(bag.dialog.getByRole('heading', { name: 'Your bag is empty' })).toBeVisible();
  });

  test('BAG-05 Remove shows "Removed {name}" and Undo puts the line back', async ({
    page,
    header,
    bag,
    toasts,
  }) => {
    await addToBag(page, forest.id, 2);
    await page.goto('/shop');
    await header.bagButton.click();
    await expect(bag.line(tote.name)).toBeVisible();

    await bag.removeLink(tote.name).click();
    await expect(toasts.withText(BAG_MESSAGES.removed(tote.name))).toBeVisible();
    await expect(bag.line(tote.name)).toHaveCount(0);

    await toasts.action(BAG_MESSAGES.removed(tote.name), 'Undo').click();
    await expect(bag.line(tote.name)).toBeVisible();
    await expect(bag.quantityOf(tote.name)).toHaveText('2');
    await expect(bag.title).toHaveText('Your bag (2)');
  });

  test('BAG-15 "Checkout" in the drawer goes to /checkout', async ({ page, product, bag }) => {
    await product.goto(tote.slug);
    expect((await product.add()).ok()).toBe(true);
    await bag.checkout.click();

    await expect(page).toHaveURL('/checkout');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Checkout');
  });
});
