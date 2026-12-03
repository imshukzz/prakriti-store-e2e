/**
 * Sign-in (prakriti-headless.php): POST /auth/login and /auth/logout, and the Bearer token that tells
 * WordPress who the customer is. Create account, confirm, reset and the rest come with the account tests.
 */
import { randomBytes } from 'node:crypto';
import { bodyObject, ok, str, wpError, type Ctx, type Reply, type Router } from '../http.ts';
import { bump, customerByEmail, state } from '../state.ts';

const PLUGIN = '/wp-json/prakriti/v1';
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
const LOGIN_WINDOW = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;

/**
 * The signed-in customer for the request's Bearer token, or null for a guest. Like the plugin's
 * determine_current_user filter, an expired or unknown token is simply "nobody".
 */
export function currentCustomerId(ctx: Ctx): number | null {
  if (!ctx.bearer) return null;
  const session = state.sessions.get(ctx.bearer);
  if (!session || session.expires < Date.now()) return null;
  const customer = state.customers.get(session.customerId);
  return customer?.verified ? customer.id : null;
}

/** prakriti_headless_account_permission(): a signed-in, verified customer, or 401 rest_not_logged_in. */
export function requireCustomer(ctx: Ctx): number | Reply {
  return currentCustomerId(ctx) ?? wpError('rest_not_logged_in', 'Please sign in again to continue.', 401);
}

export function issueToken(customerId: number): { token: string; expires: number; user_id: number } {
  const token = `${randomBytes(12).toString('hex')}.${randomBytes(32).toString('hex')}`;
  const expires = Date.now() + SEVEN_DAYS;
  state.sessions.set(token, { customerId, expires });
  return { token, expires: Math.floor(expires / 1000), user_id: customerId };
}

const authFailed = (status: number) => wpError('prakriti_auth_failed', 'Invalid email or password.', status);

/**
 * prakriti_headless_login(): the try is counted (per email and per IP) before the password is checked; the
 * 6th failure in 15 minutes gets 429. A right password takes its try back. Wrong password and unknown email
 * get the same 401. An unconfirmed account learns so only with the right password.
 */
function login(ctx: Ctx): Reply {
  const b = bodyObject(ctx);
  const email = str(b.username).trim().toLowerCase();
  const keys = { email: `login|email|${email}`, ip: `login|ip|${ctx.clientIp}` };
  let limited = false;
  for (const key of Object.values(keys)) limited = bump(key, LOGIN_WINDOW) >= LOGIN_MAX_FAILURES || limited;
  if (limited) return authFailed(429);

  const customer = customerByEmail(email);
  if (!customer || customer.password !== str(b.password)) return authFailed(401);

  state.limits.delete(keys.email);
  const ip = state.limits.get(keys.ip);
  if (ip) ip.count = Math.max(0, ip.count - 1);

  if (!customer.verified) {
    return wpError(
      'prakriti_unverified',
      `Verify your email first. We have sent a new link to ${customer.email}.`,
      403,
    );
  }
  return ok(issueToken(customer.id));
}

export function authRoutes(r: Router): void {
  r.post(`${PLUGIN}/auth/login`, login);
  r.post(`${PLUGIN}/auth/logout`, (ctx) => {
    if (!currentCustomerId(ctx))
      return wpError('rest_forbidden', 'Sorry, you are not allowed to do that.', 401);
    if (ctx.bearer) state.sessions.delete(ctx.bearer);
    return ok({ logged_out: true });
  });
}
