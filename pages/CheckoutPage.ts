import type { Locator, Page } from '@playwright/test';
import { CHECKOUT_LABELS } from '../support/test-data.ts';

export type CheckoutDetails = {
  name: string;
  mobile: string;
  email: string;
  pin: string;
  house: string;
  area: string;
  landmark?: string;
  city: string;
  state: string;
};

/** /checkout. Field ids are fixed in the storefront (co-<field>); labels come from src/lib/checkout/form.ts. */
export class CheckoutPage {
  readonly heading: Locator;
  readonly errorSummary: Locator;
  readonly notices: Locator;
  readonly paymentSection: Locator;
  readonly paymentError: Locator;
  readonly terms: Locator;
  readonly newsletter: Locator;
  readonly pay: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
    this.errorSummary = page.locator('#co-errors');
    this.notices = page.locator('#co-notices');
    this.paymentSection = page.locator('#co-payment');
    this.paymentError = this.paymentSection.getByRole('alert');
    this.terms = page.getByRole('checkbox', { name: /^I agree to the terms and conditions/ });
    this.newsletter = page.getByRole('checkbox', { name: /^Email me about new bags/ });
    this.pay = page.getByRole('button', { name: /^Pay .+ with Razorpay$/ });
  }

  async goto(): Promise<void> {
    await this.page.goto('/checkout');
  }

  field(name: keyof typeof CHECKOUT_LABELS): Locator {
    return this.page.locator(`#co-${name}`);
  }

  /** The message shown under a field (Field.tsx: `<id>-error`). */
  fieldError(name: keyof typeof CHECKOUT_LABELS): Locator {
    return this.page.locator(`#co-${name}-error`);
  }

  async fill(details: CheckoutDetails): Promise<void> {
    const byLabel = (label: string) => this.page.getByLabel(label, { exact: true });
    await byLabel(CHECKOUT_LABELS.name).fill(details.name);
    await byLabel(CHECKOUT_LABELS.mobile).fill(details.mobile);
    await byLabel(CHECKOUT_LABELS.email).fill(details.email);
    await byLabel(CHECKOUT_LABELS.pin).fill(details.pin);
    await byLabel(CHECKOUT_LABELS.house).fill(details.house);
    await byLabel(CHECKOUT_LABELS.area).fill(details.area);
    if (details.landmark !== undefined) await this.field('landmark').fill(details.landmark);
    await byLabel(CHECKOUT_LABELS.city).fill(details.city);
    await byLabel(CHECKOUT_LABELS.state).selectOption({ label: details.state });
  }

  async agreeAndPay(): Promise<void> {
    await this.terms.check();
    await this.pay.click();
  }
}
