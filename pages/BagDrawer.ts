import type { Locator, Page } from '@playwright/test';

/**
 * The bag drawer. Every lookup is scoped to the dialog: the backdrop behind it is also a button named
 * "Close bag" (src/components/ui/Overlay.tsx).
 */
export class BagDrawer {
  readonly dialog: Locator;
  readonly title: Locator;
  readonly close: Locator;
  readonly checkout: Locator;

  constructor(readonly page: Page) {
    this.dialog = page.getByRole('dialog', { name: /^Your bag/ });
    this.title = this.dialog.getByRole('heading', { name: /^Your bag \(\d+\)$/ });
    this.close = this.dialog.getByRole('button', { name: 'Close bag' });
    this.checkout = this.dialog.getByRole('link', { name: 'Checkout', exact: true });
  }

  line(name: string): Locator {
    return this.dialog.getByRole('listitem').filter({ hasText: name });
  }
}
