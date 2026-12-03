import type { Locator, Page } from '@playwright/test';

/** /shop and /shop/{category}: filters, sort, the product grid and "Load more bags" (ShopBrowser.tsx). */
export class ShopPage {
  readonly heading: Locator;
  readonly products: Locator;
  readonly cards: Locator;
  readonly cardNames: Locator;
  readonly showing: Locator;
  readonly loadMore: Locator;
  readonly sort: Locator;
  /** The desktop filter panel (an aside named "Filters"). */
  readonly filters: Locator;
  readonly activeFilters: Locator;
  readonly clearAll: Locator;
  /** Phones: the "Filters" button and the drawer it opens. */
  readonly filtersButton: Locator;
  readonly filterDrawer: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
    this.products = page.getByRole('region', { name: 'Products' });
    this.cards = this.products.getByRole('article');
    this.cardNames = this.cards.getByRole('link');
    this.showing = this.products.getByText(/^Showing \d+ of \d+$/);
    this.loadMore = this.products.getByRole('button', { name: 'Load more bags' });
    this.sort = page.locator('#shop-sort');
    this.filters = page.getByRole('complementary', { name: 'Filters' });
    this.activeFilters = page.getByRole('group', { name: 'Active filters' });
    this.clearAll = this.activeFilters.getByRole('button', { name: 'Clear all' });
    this.filtersButton = page.getByRole('button', { name: /^Filters/ });
    this.filterDrawer = page.getByRole('dialog', { name: 'Filters' });
  }

  async goto(path = '/shop'): Promise<void> {
    await this.page.goto(path);
  }

  card(name: string): Locator {
    return this.cards.filter({ has: this.page.getByRole('link', { name, exact: true }) });
  }

  /** A filter option by its label; its accessible name also carries the count ("Olive 4"). */
  option(scope: Locator, label: string): Locator {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return scope
      .getByRole('checkbox', { name: new RegExp(`^${escaped}( \\d+)?$`) })
      .or(scope.getByRole('radio', { name: new RegExp(`^${escaped}( \\d+)?$`) }));
  }

  removeChip(label: string): Locator {
    return this.activeFilters.getByRole('button', { name: `Remove filter: ${label}` });
  }
}
