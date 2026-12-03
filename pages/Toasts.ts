import type { Locator, Page } from '@playwright/test';

/** Bag and wishlist toasts (src/components/ui/Toast.tsx): role status, gone after 4.2 s. */
export class Toasts {
  constructor(readonly page: Page) {}

  withText(text: string | RegExp): Locator {
    return this.page.getByRole('status').filter({ hasText: text });
  }

  action(text: string | RegExp, label: string): Locator {
    return this.withText(text).getByRole('button', { name: label });
  }
}
