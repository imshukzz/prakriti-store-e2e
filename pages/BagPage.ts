import type { Locator, Page } from '@playwright/test';
import { BagLines } from './BagLines.ts';

/** /cart (CartPage.tsx): lines, Save for later, the discount code form and the order summary. */
export class BagPage extends BagLines {
  readonly heading: Locator;
  readonly summary: Locator;
  readonly codeInput: Locator;
  readonly apply: Locator;
  readonly codeError: Locator;
  readonly goToCheckout: Locator;

  constructor(readonly page: Page) {
    const main = page.getByRole('main');
    super(page, main, main.getByRole('region', { name: 'Items in your bag' }).getByRole('article'));
    this.heading = page.getByRole('heading', { level: 1 });
    this.summary = page.getByRole('complementary', { name: 'Order summary' });
    this.codeInput = this.summary.getByLabel('Discount code');
    this.apply = this.summary.getByRole('button', { name: /^(Apply|Applying)$/ });
    this.codeError = page.locator('#cart-code-error');
    this.goToCheckout = this.summary.getByRole('link', { name: 'Go to checkout' });
  }

  async goto(): Promise<void> {
    await this.page.goto('/cart');
  }

  saveForLater(name: string, colour: string): Locator {
    return this.scope.getByRole('button', { name: `Save ${name} in ${colour} for later` });
  }

  async applyCode(code: string): Promise<void> {
    await this.codeInput.fill(code);
    await this.apply.click();
  }

  /** The applied-code line ("WELCOME10 applied. 10% off your order."); the alert has no role. */
  appliedCode(text: string): Locator {
    return this.summary.getByText(text, { exact: true });
  }

  removeCode(): Locator {
    return this.summary.getByRole('button', { name: 'Remove', exact: true });
  }
}
