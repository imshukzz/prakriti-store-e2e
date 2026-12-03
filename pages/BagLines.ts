import type { Locator, Page } from '@playwright/test';

/** What the drawer and the bag page share: lines, steppers, notices and totals (CartParts.tsx). */
export class BagLines {
  constructor(
    readonly page: Page,
    readonly scope: Locator,
    /** One element per bag line. */
    readonly lines: Locator,
  ) {}

  /** A "what changed" message (lib/cart/messages.ts). The warning box has no role, so match its words. */
  notice(text: string): Locator {
    return this.scope.getByText(text, { exact: true });
  }

  line(name: string): Locator {
    return this.lines.filter({ has: this.page.getByRole('link', { name, exact: true }) });
  }

  stepper(name: string): Locator {
    return this.scope.getByRole('group', { name: `Quantity for ${name}` });
  }

  quantityOf(name: string): Locator {
    return this.stepper(name).locator('span');
  }

  increase(name: string): Locator {
    return this.scope.getByRole('button', { name: `Increase quantity of ${name}` });
  }

  /** The minus button: "Decrease quantity of X", or "Remove X" when the line is at 1. */
  decrease(name: string): Locator {
    return this.stepper(name).getByRole('button').first();
  }

  removeLink(name: string): Locator {
    return this.scope.getByRole('button', { name: `Remove ${name} from bag` });
  }

  /** A totals row by its label: "Subtotal", "Discount (WELCOME10)", "Delivery", "Total". */
  total(label: string): Locator {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return this.scope
      .getByRole('term')
      .filter({ hasText: new RegExp(`^${escaped}$`) })
      .locator('xpath=following-sibling::dd[1]');
  }
}
