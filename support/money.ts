/**
 * Rupee amounts the way the storefront prints them, built with Intl (en-IN) rather than copied from the
 * storefront's own formatter, so the tests check its output against an independent answer.
 *
 *   rupees(249900)   -> "₹2,499"       whole rupees drop the paise
 *   rupees(179950)   -> "₹1,799.50"
 *   rupees(12345600) -> "₹1,23,456"     Indian grouping
 *   rupees(-50000)   -> "−₹500"         a real minus sign (U+2212), before the symbol
 */
export const MINUS = '−';

export function rupees(paise: number): string {
  if (!Number.isInteger(paise)) throw new RangeError(`Expected whole paise, got ${paise}`);
  const abs = Math.abs(paise);
  const hasPaise = abs % 100 !== 0;
  const body = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(abs / 100);
  return `${paise < 0 ? MINUS : ''}₹${body}`;
}

/** Rupees (a fixture price) to paise. */
export const paise = (rupeeAmount: number): number => Math.round(rupeeAmount * 100);
