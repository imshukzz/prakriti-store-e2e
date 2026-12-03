import type { Locator, Page } from '@playwright/test';

/** /shop and /shop/{category}: filters, sort, the product grid and "Load more bags". */
export class ShopPage {
  readonly heading: Locator;
  readonly products: Locator;
  readonly cards: Locator;
  readonly showing: Locator;
  readonly loadMore: Locator;
  readonly sort: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
    this.products = page.getByRole('region', { name: 'Products' });
    this.cards = this.products.getByRole('article');
    this.showing = this.products.getByText(/^Showing \d+ of \d+$/);
    this.loadMore = this.products.getByRole('button', { name: 'Load more bags' });
    this.sort = page.locator('#shop-sort');
  }

  async goto(path = '/shop'): Promise<void> {
    await this.page.goto(path);
  }

  card(name: string): Locator {
    return this.cards.filter({ has: this.page.getByRole('link', { name, exact: true }) });
  }
}
