/**
 * The suite's `test`: Playwright's, plus
 *   clientIp   a client IP of its own for every test, sent as x-test-client-ip (the storefront's
 *              TRUSTED_IP_HEADER), so WordPress's per-IP limits never mix tests up
 *   mock       the fake WordPress's test controls, scoped to that IP
 *   razorpay   the fake Razorpay, installed for every test so nothing ever reaches razorpay.com
 *   page objects
 */
import { test as base, expect } from '@playwright/test';
import { BagDrawer } from '../pages/BagDrawer.ts';
import { BagPage } from '../pages/BagPage.ts';
import { CheckoutPage } from '../pages/CheckoutPage.ts';
import { OrderPage } from '../pages/OrderPage.ts';
import { ProductPage } from '../pages/ProductPage.ts';
import { SearchOverlay } from '../pages/SearchOverlay.ts';
import { ShopPage } from '../pages/ShopPage.ts';
import { SiteHeader } from '../pages/SiteHeader.ts';
import { Toasts } from '../pages/Toasts.ts';
import { CLIENT_IP_HEADER } from '../support/env.ts';
import { FakeRazorpay } from '../support/fake-razorpay.ts';
import { MockClient } from '../support/mock-client.ts';

type Fixtures = {
  clientIp: string;
  mock: MockClient;
  razorpay: FakeRazorpay;
  header: SiteHeader;
  shop: ShopPage;
  product: ProductPage;
  bag: BagDrawer;
  bagPage: BagPage;
  search: SearchOverlay;
  toasts: Toasts;
  checkout: CheckoutPage;
  order: OrderPage;
};

let sequence = 0;

export const test = base.extend<Fixtures>({
  // A unique IPv6 address per test: worker index and a counter. The storefront accepts [0-9a-f:.] only.
  clientIp: async ({}, use, testInfo) => {
    const ip = `fd00::${testInfo.workerIndex.toString(16)}:${(++sequence).toString(16)}`;
    testInfo.annotations.push({ type: 'client-ip', description: ip });
    await use(ip);
  },
  extraHTTPHeaders: async ({ clientIp }, use) => {
    await use({ [CLIENT_IP_HEADER]: clientIp });
  },
  mock: async ({ clientIp }, use) => {
    await use(new MockClient(clientIp));
  },
  razorpay: [
    async ({ context, mock }, use) => {
      const razorpay = new FakeRazorpay(context, mock);
      await razorpay.install();
      await use(razorpay);
    },
    { auto: true },
  ],
  header: async ({ page }, use) => use(new SiteHeader(page)),
  shop: async ({ page }, use) => use(new ShopPage(page)),
  product: async ({ page }, use) => use(new ProductPage(page)),
  bag: async ({ page }, use) => use(new BagDrawer(page)),
  bagPage: async ({ page }, use) => use(new BagPage(page)),
  search: async ({ page }, use) => use(new SearchOverlay(page)),
  toasts: async ({ page }, use) => use(new Toasts(page)),
  checkout: async ({ page }, use) => use(new CheckoutPage(page)),
  order: async ({ page }, use) => use(new OrderPage(page)),
});

export { expect };
