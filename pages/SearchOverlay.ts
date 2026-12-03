import type { Locator, Page } from '@playwright/test';

/** The search overlay from the header (SearchOverlay.tsx): live results from 2 characters, Enter for the page. */
export class SearchOverlay {
  readonly dialog: Locator;
  readonly input: Locator;
  readonly popular: Locator;
  readonly recent: Locator;
  readonly resultCount: Locator;
  readonly results: Locator;

  constructor(readonly page: Page) {
    this.dialog = page.getByRole('dialog', { name: 'Search the store' });
    this.input = page.locator('#pk-search-input');
    this.popular = this.dialog.getByRole('heading', { name: 'Popular searches' });
    this.recent = this.dialog.getByRole('heading', { name: 'Recent', exact: true });
    this.resultCount = this.dialog.getByText(/^\d+ bags? found/);
    this.results = this.dialog.getByRole('listitem').getByRole('link');
  }

  /** Opens the overlay from the header (the search page has a "Search" button of its own). */
  async open(): Promise<void> {
    await this.page.getByRole('banner').getByRole('button', { name: 'Search', exact: true }).click();
    await this.input.waitFor();
  }

  /** The chips under "Recent", newest first. */
  recentChips(): Locator {
    return this.recent.locator('xpath=../following-sibling::*[1]').getByRole('link');
  }
}
