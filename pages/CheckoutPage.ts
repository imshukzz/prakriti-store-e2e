import type { Locator, Page } from '@playwright/test';
import { CHECKOUT_LABELS, PAYMENT_MESSAGES } from '../support/test-data.ts';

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

type Field = keyof typeof CHECKOUT_LABELS;

/** /checkout. Field ids are fixed in the storefront (co-<field>); labels come from src/lib/checkout/form.ts. */
export class CheckoutPage {
  readonly heading: Locator;
  readonly errorSummary: Locator;
  readonly notices: Locator;
  readonly paymentSection: Locator;
  /** "Payment not completed" and its message, in the Payment section. */
  readonly paymentError: Locator;
  readonly terms: Locator;
  readonly newsletter: Locator;
  readonly pay: Locator;
  readonly savedAddresses: Locator;
  readonly signedInAs: Locator;
  readonly policyDialog: Locator;
  /** Phones: "Show order summary (n items)" / "Hide order summary". */
  readonly summaryToggle: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
    this.errorSummary = page.locator('#co-errors');
    this.notices = page.locator('#co-notices');
    this.paymentSection = page.locator('#co-payment');
    this.paymentError = this.paymentSection.getByRole('alert');
    this.terms = page.getByRole('checkbox', { name: /^I agree to the terms and conditions/ });
    this.newsletter = page.getByRole('checkbox', { name: /^Email me about new bags/ });
    this.pay = page.getByRole('button', { name: /^Pay .+ with Razorpay$/ });
    this.savedAddresses = page.getByRole('radiogroup', { name: 'Saved addresses' });
    this.signedInAs = page.getByText(/^Signed in as /);
    this.policyDialog = page.getByRole('dialog');
    this.summaryToggle = page.getByRole('button', { name: /order summary/ });
  }

  async goto(): Promise<void> {
    await this.page.goto('/checkout');
  }

  field(name: Field): Locator {
    return this.page.locator(`#co-${name}`);
  }

  /** The message shown under a field (Field.tsx: `<id>-error`). */
  fieldError(name: Field): Locator {
    return this.page.locator(`#co-${name}-error`);
  }

  /** The error summary's link for a field: "{Label}: {message}". */
  errorLink(name: Field): Locator {
    return this.errorSummary.getByRole('link', {
      name: new RegExp(`^${CHECKOUT_LABELS[name].replace('.', '\\.')}:`),
    });
  }

  savedAddress(title: string): Locator {
    return this.savedAddresses.getByRole('radio', { name: new RegExp(`^${title}\\b`) });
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

  /** The payment alert, with its title and the given message. */
  paymentFailure(message: string): Locator {
    return this.paymentError.filter({ hasText: PAYMENT_MESSAGES.title }).filter({ hasText: message });
  }
}
