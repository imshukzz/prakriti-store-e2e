/**
 * A stand-in for Razorpay Checkout. Every request to *.razorpay.com is stopped; checkout.js is answered with
 * a small script that defines window.Razorpay and acts out one outcome when the window "opens":
 *
 *   success   calls the handler with a correctly signed payment
 *   fail      fires the payment.failed callback (a declined payment)
 *   dismiss   calls modal.ondismiss (the shopper closed the window)
 *   badsig    calls the handler with a signature that does not match
 *   pending   like success, but WordPress fails to confirm it (the mock answers 502 once)
 *
 * The signature is HMAC-SHA256 of "<razorpay_order_id>|<razorpay_payment_id>" with the dummy key secret the
 * mock checks against, because the storefront only accepts a 64-hex signature and a `pay_<alphanumeric>` id
 * (storefront/src/server/schemas.ts).
 */
import type { BrowserContext } from '@playwright/test';
import { RAZORPAY_KEY_SECRET } from './env.ts';
import type { MockClient } from './mock-client.ts';

export type RazorpayMode = 'success' | 'fail' | 'dismiss' | 'badsig' | 'pending';

export const CHECKOUT_JS = 'https://checkout.razorpay.com/v1/checkout.js';
const RAZORPAY_HOSTS = /^https:\/\/([a-z0-9-]+\.)*razorpay\.com(\/|$)/;
const OPENED_BINDING = '__e2eRazorpayOpened';

/** The options the storefront opened a payment window with. */
export type RazorpayOpen = {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  prefill: Record<string, string>;
};

const stub = (secret: string) => `(() => {
  const SECRET = ${JSON.stringify(secret)};
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  async function sign(message) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)));
  }
  const paymentId = () => 'pay_E2E' + Math.random().toString(36).slice(2, 12).replace(/[^a-z0-9]/gi, '');
  class Razorpay {
    constructor(options) { this.options = options; this.events = {}; }
    on(event, run) { this.events[event] = run; }
    close() {}
    open() {
      const o = this.options;
      const mode = window.__rzpMode || 'success';
      setTimeout(async () => {
        // Tell the test first (it survives the page navigating away), then act out the outcome.
        await window.${OPENED_BINDING}({ key: o.key, order_id: o.order_id, amount: o.amount, currency: o.currency, prefill: o.prefill });
        const id = paymentId();
        if (mode === 'success' || mode === 'pending') {
          o.handler({ razorpay_payment_id: id, razorpay_order_id: o.order_id, razorpay_signature: await sign(o.order_id + '|' + id) });
        } else if (mode === 'badsig') {
          o.handler({ razorpay_payment_id: id, razorpay_order_id: o.order_id, razorpay_signature: '0'.repeat(64) });
        } else if (mode === 'fail') {
          this.events['payment.failed'] && this.events['payment.failed']({ error: { code: 'BAD_REQUEST_ERROR', reason: 'payment_failed' } });
        } else if (mode === 'dismiss') {
          o.modal && o.modal.ondismiss && o.modal.ondismiss();
        }
      }, 0);
    }
  }
  window.Razorpay = Razorpay;
})();`;

export class FakeRazorpay {
  private scriptAvailable = true;
  /** Every payment window the storefront opened in this test, in order. */
  readonly opens: RazorpayOpen[] = [];

  constructor(
    private readonly context: BrowserContext,
    private readonly mock: MockClient,
  ) {}

  /** Stops every Razorpay request and serves the stub for checkout.js. Runs for every test. */
  async install(): Promise<void> {
    await this.context.exposeFunction(OPENED_BINDING, (options: RazorpayOpen) => {
      this.opens.push(options);
    });
    await this.context.route(RAZORPAY_HOSTS, (route) => {
      if (this.scriptAvailable && route.request().url() === CHECKOUT_JS) {
        return route.fulfill({ contentType: 'application/javascript', body: stub(RAZORPAY_KEY_SECRET) });
      }
      return route.abort('blockedbyclient');
    });
  }

  /** The outcome of the next payment window. Set it before pressing Pay. */
  async willReturn(mode: RazorpayMode): Promise<void> {
    if (mode === 'pending') await this.mock.failNext('/razorpay/confirm', 502);
    const set = `window.__rzpMode = ${JSON.stringify(mode)};`;
    await this.context.addInitScript(set);
    for (const page of this.context.pages()) await page.evaluate(set);
  }

  /** checkout.js never loads (blocked network, Razorpay down). */
  blockScript(): void {
    this.scriptAvailable = false;
  }
}
