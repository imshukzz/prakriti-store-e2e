import type { Locator, Page } from '@playwright/test';

/** /products/{slug}: colours, stock line, quantity and Add to bag. */
export class ProductPage {
  readonly heading: Locator;
  readonly colours: Locator;
  readonly quantity: Locator;
  readonly increase: Locator;
  readonly decrease: Locator;
  /** "Add to bag, ₹2,499". The phone sticky bar's button is plain "Add to bag", so it never matches. */
  readonly addToBag: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
    this.colours = page.getByRole('group', { name: 'Colour' });
    this.quantity = page.getByRole('group', { name: 'Quantity' });
    this.increase = this.quantity.getByRole('button', { name: 'Increase quantity' });
    this.decrease = this.quantity.getByRole('button', { name: 'Decrease quantity' });
    this.addToBag = page.getByRole('button', { name: /^Add to bag, / });
  }

  async goto(slug: string, colour?: string): Promise<void> {
    await this.page.goto(`/products/${slug}${colour ? `?colour=${colour}` : ''}`);
  }

  colour(name: string): Locator {
    return this.colours.getByRole('button', { name, exact: true });
  }

  async setQuantity(n: number): Promise<void> {
    for (let i = 1; i < n; i++) await this.increase.click();
  }
}
