import type { Locator, Page } from '@playwright/test';

/** The header on every page except checkout. */
export class SiteHeader {
  readonly bagButton: Locator;
  readonly searchButton: Locator;
  readonly menuButton: Locator;

  constructor(readonly page: Page) {
    // "Bag, 1 item" / "Bag, 2 items" (src/components/ui/IconButton.tsx BagPill)
    this.bagButton = page.getByRole('button', { name: /^Bag, \d+ items?$/ });
    this.searchButton = page.getByRole('button', { name: 'Search', exact: true });
    this.menuButton = page.getByRole('button', { name: 'Open menu' });
  }
}
