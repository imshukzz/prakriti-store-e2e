/**
 * Sign-in (prakriti-headless /auth/*). Phase 1 has guests only: no customer is ever signed in yet.
 * Customers, tokens and the /auth routes arrive with the account tests.
 */
import type { Ctx } from '../http.ts';

/** The signed-in customer for the request's Bearer token, or null for a guest. */
export function currentCustomerId(ctx: Ctx): number | null {
  if (!ctx.bearer) return null;
  return null;
}
