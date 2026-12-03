/**
 * Shopper details and the storefront's own words, kept in one place when more than one test uses them.
 * Every string is copied from the storefront's code; the comment says where.
 */
import { SETTINGS } from '../mock-wp/fixtures/settings.ts';

/** A guest who fills in the checkout form. */
export const GUEST = {
  name: 'Asha Rao',
  firstName: 'Asha',
  mobile: '9876543210',
  email: 'asha.guest@example.test',
  pin: '411001',
  house: 'Flat 12B, Lotus Apartments',
  area: 'MG Road, Camp',
  landmark: 'Near the post office',
  city: 'Pune',
  state: 'Maharashtra',
} as const;

export const STORE_NAME = 'Prakriti';
export const pageTitle = (title: string) => `${title} · ${STORE_NAME}`;

/** src/components/ui/IconButton.tsx BagPill */
export const bagButtonName = (count: number) => `Bag, ${count} ${count === 1 ? 'item' : 'items'}`;

/** src/lib/checkout/form.ts */
export const CHECKOUT_LABELS = {
  name: 'Full name',
  mobile: 'Mobile number',
  email: 'Email',
  pin: 'PIN code',
  house: 'Flat or House no.',
  area: 'Area or Street',
  landmark: 'Landmark',
  city: 'City',
  state: 'State',
  terms: 'Terms',
} as const;

/** src/lib/checkout/form.ts checkoutMessages */
export const CHECKOUT_MESSAGES = {
  name: 'Enter your full name.',
  mobileEmpty: 'Enter a 10-digit mobile number.',
  mobile: 'Enter a valid 10-digit mobile number, like 98765 43210.',
  email: 'Enter an email address like name@example.com.',
  pinEmpty: 'Enter a 6-digit PIN code.',
  pin: 'Enter a valid 6-digit PIN code, like 411001.',
  house: 'Enter your flat or house number.',
  area: 'Enter your area or street.',
  city: 'Enter your city.',
  state: 'Choose your state or union territory.',
  terms: 'Agree to the terms to place your order.',
  tooLong: 'Keep this shorter, please.',
} as const;

/** src/components/ui/Field.tsx ErrorSummary */
export const errorSummaryTitle = (n: number) => `Check ${n} ${n === 1 ? 'field' : 'fields'} to continue`;

/** src/components/checkout/Confirmation.tsx */
export const CONFIRMATION = {
  thanks: (firstName: string) => `Thank you, ${firstName}. Your order is in.`,
  emailLine: (email: string) => `We will email a confirmation to ${email} and send tracking when it ships.`,
  pending: 'Your payment is being confirmed',
  totalPaid: 'Total paid',
} as const;

export { SETTINGS };
