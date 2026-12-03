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

/**
 * The payment alert's words: its title, then one message. From src/lib/checkout/form.ts (declined, closed),
 * src/components/checkout/CheckoutPage.tsx (offline, noWindow) and src/server/errors.ts (the rest).
 */
export const PAYMENT_MESSAGES = {
  title: 'Payment not completed',
  declined:
    'The payment was declined. No money was taken. Try again with another UPI app, card, bank or wallet.',
  closed: 'You closed the payment window before paying. No money was taken. You can try again.',
  offline: 'We could not reach the shop. Check your internet connection and try again.',
  noWindow: 'The payment window could not open. Check your internet connection and try again.',
  notConfirmed:
    'We could not confirm this payment yet. If money was taken, we will either confirm your order or refund it. Contact us if you have questions.',
  rateLimited: 'Please wait a few minutes and try again.',
} as const;

/** src/components/checkout/Confirmation.tsx */
export const CONFIRMATION = {
  thanks: (firstName: string) => `Thank you, ${firstName}. Your order is in.`,
  emailLine: (email: string) => `We will email a confirmation to ${email} and send tracking when it ships.`,
  pending: 'Your payment is being confirmed',
  pendingLine:
    'Some payment methods take a few minutes. We are holding your bag and will email you as soon as the payment is confirmed.',
  totalPaid: 'Total paid',
  totalAwaiting: 'Total, awaiting payment',
} as const;

/** src/lib/cart/messages.ts. `what` is "{name} in {colour}", or just the name for a bag without colours. */
const what = (name: string, colour = '') => (colour ? `${name} in ${colour}` : name);
export const BAG_MESSAGES = {
  soldOutRemoved: (name: string, colour?: string) =>
    `${what(name, colour)} has sold out, so we removed it from your bag.`,
  lowered: (n: number, name: string, colour?: string) =>
    `Only ${n} of ${what(name, colour)} are left, so we changed your quantity to ${n}.`,
  priceChanged: (name: string, colour: string, from: string, to: string) =>
    `The price of ${what(name, colour)} changed from ${from} to ${to} since you added it.`,
  removed: (name: string) => `Removed ${name}`,
  addCapped: (max: number) => `Only ${max} available, so your bag has the most we can send.`,
  quantityCapped: (max: number) => `Only ${max} of this colour available.`,
  savedToWishlist: (name: string) => `Saved ${name} to your wishlist`,
} as const;

/** Coupon errors: "Enter a discount code." is the browser's; the rest are prakriti-headless's (includes/cart.php). */
export const COUPON_MESSAGES = {
  empty: 'Enter a discount code.',
  notFound: 'We could not find that code. Check the spelling and try again.',
  expired: 'This code has expired.',
  minimum: (min: string, add: string) =>
    `This code needs a subtotal of ${min} or more. Add ${add} to use it.`,
} as const;

/** src/app/not-found.tsx */
export const NOT_FOUND_HEADING = 'We cannot find that page';

export { SETTINGS };
