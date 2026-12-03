import type { Locator, Page, Response } from '@playwright/test';

/** /products/{slug}: colours, stock line, quantity, Add to bag, Notify me, PIN check (ProductView.tsx). */
export class ProductPage {
  readonly heading: Locator;
  readonly colours: Locator;
  readonly colourLegend: Locator;
  /** The stock line and its dispatch sentence (#pdp-status). */
  readonly status: Locator;
  readonly quantity: Locator;
  readonly quantityValue: Locator;
  readonly increase: Locator;
  readonly decrease: Locator;
  /** "Add to bag, ₹2,499". The phone sticky bar's button is plain "Add to bag", so it never matches. */
  readonly addToBag: Locator;
  /** The phone bar that appears once the buy row has scrolled away. */
  readonly stickyBar: Locator;
  readonly stickyAdd: Locator;
  readonly mainPhoto: Locator;
  readonly pinInput: Locator;
  readonly pinCheck: Locator;
  readonly pinMessage: Locator;
  readonly origin: Locator;
  readonly notifyEmail: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
    this.colours = page.getByRole('group', { name: 'Colour' });
    this.colourLegend = page.locator('legend').filter({ hasText: /^Colour:/ });
    this.status = page.locator('#pdp-status');
    this.quantity = page.getByRole('group', { name: 'Quantity', exact: true });
    this.quantityValue = this.quantity.locator('span');
    this.increase = this.quantity.getByRole('button', { name: 'Increase quantity' });
    this.decrease = this.quantity.getByRole('button', { name: 'Decrease quantity' });
    this.addToBag = page.getByRole('button', { name: /^Add to bag, / });
    this.stickyBar = page.getByRole('region', { name: 'Add to bag' });
    this.stickyAdd = this.stickyBar.getByRole('button', { name: 'Add to bag', exact: true });
    this.mainPhoto = page.getByRole('button', { name: /^Enlarge image/ }).locator('img');
    this.pinInput = page.getByLabel('Check delivery to your PIN code');
    this.pinCheck = page.getByRole('button', { name: 'Check', exact: true });
    this.pinMessage = page.locator('#pdp-pin-msg');
    this.origin = page.getByText(/^Country of origin:/);
    this.notifyEmail = page.locator('#pdp-notify');
  }

  async goto(slug: string, colour?: string) {
    return this.page.goto(`/products/${slug}${colour ? `?colour=${colour}` : ''}`);
  }

  /** A colour swatch. A sold-out one is named "{colour}, sold out". */
  colour(name: string): Locator {
    return this.colours.getByRole('button', { name, exact: true });
  }

  async setQuantity(n: number): Promise<void> {
    for (let i = 1; i < n; i++) await this.increase.click();
  }

  /**
   * Presses Add to bag (or the phone's sticky one) and waits for the storefront's answer from
   * POST /api/cart/items. A lost click then fails here as "no request" rather than later as "no drawer".
   */
  async add(button: Locator = this.addToBag): Promise<Response> {
    const answer = this.page.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/cart/items',
    );
    await button.click();
    return answer;
  }
}
