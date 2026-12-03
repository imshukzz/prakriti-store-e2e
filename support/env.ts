/**
 * Settings shared by the fake WordPress, the storefront launcher and the tests. Every secret is a dummy
 * test value. An optional .env file (see .env.example) can change the defaults.
 */
import { resolve } from 'node:path';

try {
  process.loadEnvFile(resolve(import.meta.dirname, '../.env'));
} catch {
  // No .env file: the defaults below apply.
}

const env = (name: string, fallback: string) => process.env[name]?.trim() || fallback;

export const MOCK_PORT = Number(env('MOCK_WP_PORT', '8080'));
/**
 * Host the storefront uses to reach the mock. Must end in ".local" for next/image (see NOTES.md). It resolves
 * to 127.0.0.1 inside the storefront's process only (support/resolve-mock-host.cjs).
 */
export const MOCK_HOST = env('MOCK_WP_HOST', 'mock-wp.local');
export const MOCK_URL = `http://${MOCK_HOST}:${MOCK_PORT}`;
/** The address tests and the launcher use to talk to the mock directly (no hosts-file entry needed). */
export const MOCK_DIRECT_URL = `http://127.0.0.1:${MOCK_PORT}`;

/** Not 3100: the storefront's own e2e setup uses that port. */
export const STOREFRONT_PORT = 3200;
export const STOREFRONT_URL = `http://localhost:${STOREFRONT_PORT}`;
export const STOREFRONT_DIR = resolve(
  import.meta.dirname,
  '..',
  env('STOREFRONT_DIR', '../prakriti-storefront/storefront'),
);

// The storefront refuses either secret below 32 characters (src/server/env.ts), hence the padding.
export const BFF_SECRET = env('PRAKRITI_BFF_SECRET', 'test-bff-secret-not-real-0000000000');
export const REVALIDATE_SECRET = env('REVALIDATE_SECRET', 'test-revalidate-secret-not-real-000');
/** The fake Razorpay signs payments with this, as Razorpay signs with the key secret. */
export const RAZORPAY_KEY_SECRET = 'test-razorpay-key-secret';
export const RAZORPAY_KEY_ID = 'rzp_test_E2Emock0001';

/** The storefront reads the shopper's IP from this header (TRUSTED_IP_HEADER). */
export const CLIENT_IP_HEADER = 'x-test-client-ip';
/** The mock's /__test routes answer only requests carrying this header. */
export const TEST_CONTROL_HEADER = 'x-test-control';
