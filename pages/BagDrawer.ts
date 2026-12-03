import type { Locator, Page } from '@playwright/test';
import { BagLines } from './BagLines.ts';

/**
 * The bag drawer (CartDrawer.tsx). Every lookup is scoped to the dialog: the backdrop behind it is also a
 * button named "Close bag" (src/components/ui/Overlay.tsx).
 */
export class BagDrawer extends BagLines {
  readonly dialog: Locator;
  readonly title: Locator;
  readonly close: Locator;
  readonly checkout: Locator;
  readonly viewBag: Locator;

  constructor(readonly page: Page) {
    const dialog = page.getByRole('dialog', { name: /^Your bag/ });
    super(page, dialog, dialog.getByRole('listitem'));
    this.dialog = dialog;
    this.title = dialog.getByRole('heading', { name: /^Your bag \(\d+\)$/ });
    this.close = dialog.getByRole('button', { name: 'Close bag' });
    this.checkout = dialog.getByRole('link', { name: 'Checkout', exact: true });
    this.viewBag = dialog.getByRole('link', { name: 'View bag and add a code' });
  }
}
