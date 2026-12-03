import type { Locator, Page } from '@playwright/test';

/** The <dd> that follows a <dt> with this exact text, inside `scope`. */
const definitionFor = (scope: Locator | Page, term: string): Locator =>
  scope
    .getByRole('term')
    .filter({ hasText: new RegExp(`^${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) })
    .locator('xpath=following-sibling::dd[1]');

/** /order/{key}: the confirmation page (src/components/checkout/Confirmation.tsx). */
export class OrderPage {
  readonly heading: Locator;
  readonly items: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
    this.items = page.getByRole('region', { name: 'What you ordered' });
  }

  /** A fact at the top: "Order", "Placed", "Status" or "Total". */
  fact(term: 'Order' | 'Placed' | 'Status' | 'Total'): Locator {
    return definitionFor(this.page, term);
  }

  /** A totals row in "What you ordered": "Subtotal", "Delivery", "Total paid"... */
  total(label: string): Locator {
    return definitionFor(this.items, label);
  }
}
