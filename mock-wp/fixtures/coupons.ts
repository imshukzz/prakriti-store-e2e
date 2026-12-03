/**
 * Discount codes. WooCommerce stores codes in lower case and matches them without regard to case.
 * Amounts are paise.
 */
export type CouponFixture = {
  code: string;
  description: string;
  type: 'percent' | 'fixed_cart';
  /** Percent for `percent`, paise for `fixed_cart`. */
  amount: number;
  /** Paise. The displayed subtotal (tax included) must reach it. */
  minimumAmount?: number;
  /** ISO date; the code stops working after this day. */
  expires?: string;
};

export const COUPONS: CouponFixture[] = [
  { code: 'welcome10', description: '10% off your order', type: 'percent', amount: 10 },
  { code: 'flat500', description: '₹500 off your order', type: 'fixed_cart', amount: 50_000 },
  {
    code: 'old2025',
    description: 'Last year’s sale',
    type: 'percent',
    amount: 20,
    expires: '2025-12-31T23:59:59',
  },
  {
    code: 'big5000',
    description: '15% off orders of ₹5,000 or more',
    type: 'percent',
    amount: 15,
    minimumAmount: 500_000,
  },
];
