/**
 * Runs once before the tests. Resets the fake WordPress, then makes sure the storefront on :3100 really
 * talks to it: locally Playwright reuses a server that is already running, and that could be a storefront
 * pointed at a real WordPress.
 */
import { SETTINGS } from '../mock-wp/fixtures/settings.ts';
import { STOREFRONT_URL } from './env.ts';
import { MockClient } from './mock-client.ts';

export default async function globalSetup(): Promise<void> {
  await new MockClient('global-setup').reset();

  const res = await fetch(`${STOREFRONT_URL}/api/settings`);
  const body = (await res.json().catch(() => null)) as { settings?: { contact_email?: string } } | null;
  if (body?.settings?.contact_email !== SETTINGS.contact_email) {
    throw new Error(
      `The storefront on ${STOREFRONT_URL} is not using the fake WordPress (its contact email is ` +
        `${JSON.stringify(body?.settings?.contact_email)}). Stop whatever runs on that port and try again.`,
    );
  }
}
