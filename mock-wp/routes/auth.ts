/**
 * Sign-in and account links (prakriti-headless.php, includes/account.php): /auth/login and /logout,
 * /auth/register, /auth/verify(/check), /auth/forgot, /auth/reset(/check), and the Bearer token that tells
 * WordPress who the customer is. Emails are kept for GET /__test/emails instead of being sent.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STOREFRONT_DIR, STOREFRONT_URL } from '../../support/env.ts';
import { SITE_TITLE } from '../fixtures/settings.ts';
import { bodyObject, ok, str, wpError, type Ctx, type Reply, type Router } from '../http.ts';
import { bump, customerByEmail, state, type Customer, type Email } from '../state.ts';

const PLUGIN = '/wp-json/prakriti/v1';
const MINUTE = 60 * 1000;
const SEVEN_DAYS = 7 * 24 * 60 * MINUTE;
const LOGIN_WINDOW = 15 * MINUTE;
const LOGIN_MAX_FAILURES = 5;
const LINK_MAX = 10;
const VERIFY_TTL = 24 * 60 * MINUTE;
const RESET_TTL = 60 * MINUTE;
const TEXT_MAX = 120;

/* ---------- Tokens ---------- */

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

/** Signs the customer out everywhere (prakriti_headless_revoke_all_tokens). */
export function revokeAll(customerId: number): void {
  for (const [token, s] of state.sessions) if (s.customerId === customerId) state.sessions.delete(token);
}

/* ---------- Limits and rules ---------- */

/** prakriti_headless_limited(): counts one try per key; refused once any key was already at `max`. */
function limited(keys: string[], max: number, windowMs: number): boolean {
  let over = false;
  for (const key of keys) over = bump(`account|${key}`, windowMs) >= max || over;
  return over;
}

const tooMany = () => wpError('prakriti_account_limited', 'Please wait a few minutes and try again.', 429);
const invalidFields = (fields: Record<string, string>) =>
  wpError('prakriti_invalid_fields', 'Check the highlighted fields.', 400, { fields });
const linkInvalid = () => wpError('prakriti_link_invalid', 'This link has expired or was already used.', 400);

/** The plugin's list of 10,000 common passwords, read from the storefront checkout when it is there. */
const COMMON_PASSWORDS: Set<string> = (() => {
  try {
    const file = join(STOREFRONT_DIR, '..', 'wordpress', 'prakriti-headless', 'data', 'common-passwords.txt');
    return new Set(
      readFileSync(file, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim().toLowerCase())
        .filter(Boolean),
    );
  } catch {
    // Entries checked to be in the plugin's list.
    return new Set(['qwerty123', 'football1', '12345678', 'trustno1']);
  }
})();

/** prakriti_headless_password_error(): empty when the password is acceptable. */
export function passwordError(
  password: string,
  c: Pick<Customer, 'email' | 'firstName' | 'lastName'>,
): string {
  if (password.length < 8) return 'Use at least 8 characters.';
  if (password.length > 200) return 'Use 200 characters or fewer.';
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) return 'This password is too common. Choose one that is harder to guess.';
  const email = c.email.toLowerCase();
  const personal = [
    email,
    email.split('@')[0] ?? '',
    c.firstName,
    c.lastName,
    c.firstName + c.lastName,
    `${c.firstName} ${c.lastName}`,
  ];
  for (const word of personal) {
    const w = word.trim().toLowerCase();
    if (w.length >= 3 && lower === w) return 'Do not use your email or your name as your password.';
  }
  return '';
}

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

/* ---------- Emails ---------- */

const SUBJECTS: Record<Email['kind'], string> = {
  verify: `Confirm your email for ${SITE_TITLE}`,
  exists: `You already have a ${SITE_TITLE} account`,
  welcome: `Welcome to ${SITE_TITLE}`,
  reset: `Reset your ${SITE_TITLE} password`,
};

function newVerifyLink(customer: Customer): string {
  for (const [selector, t] of state.verifyTokens)
    if (t.customerId === customer.id) state.verifyTokens.delete(selector);
  const selector = randomBytes(12).toString('hex');
  const verifier = randomBytes(32).toString('hex');
  state.verifyTokens.set(selector, { customerId: customer.id, verifier, expires: Date.now() + VERIFY_TTL });
  return `${STOREFRONT_URL}/account/verify?t=${selector}.${verifier}`;
}

function newResetLink(customer: Customer): string {
  const key = randomBytes(10).toString('base64url').slice(0, 20);
  state.resetKeys.set(customer.login, { key, expires: Date.now() + RESET_TTL });
  return `${STOREFRONT_URL}/account/reset/new?login=${encodeURIComponent(customer.login)}&key=${encodeURIComponent(key)}`;
}

/** prakriti_headless_queue_account_email(): kept, not sent. */
export function sendEmail(kind: Email['kind'], customer: Customer): void {
  const link =
    kind === 'verify'
      ? newVerifyLink(customer)
      : kind === 'reset'
        ? newResetLink(customer)
        : kind === 'exists'
          ? `${STOREFRONT_URL}/account/sign-in`
          : `${STOREFRONT_URL}/account`;
  state.emails.push({
    at: new Date().toISOString(),
    to: customer.email,
    kind,
    subject: SUBJECTS[kind],
    link,
  });
}

/* ---------- Routes ---------- */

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
  let over = false;
  for (const key of Object.values(keys)) over = bump(key, LOGIN_WINDOW) >= LOGIN_MAX_FAILURES || over;
  if (over) return authFailed(429);

  const customer = customerByEmail(email);
  if (!customer || customer.password !== str(b.password)) return authFailed(401);

  state.limits.delete(keys.email);
  const ip = state.limits.get(keys.ip);
  if (ip) ip.count = Math.max(0, ip.count - 1);

  if (!customer.verified) {
    // A new link at most every 5 minutes.
    if (!limited([`resend|${customer.id}`], 1, 5 * MINUTE)) sendEmail('verify', customer);
    return wpError(
      'prakriti_unverified',
      `Verify your email first. We have sent a new link to ${customer.email}.`,
      403,
    );
  }
  return ok(issueToken(customer.id));
}

/** Same answer whether or not the email has an account; a filled-in honeypot does nothing. */
function register(ctx: Ctx): Reply {
  const b = bodyObject(ctx);
  const email = str(b.email).trim().toLowerCase();
  const first = str(b.first_name).trim();
  const last = str(b.last_name).trim();
  const done = ok({ result: 'check_email' });
  if (str(b.website).trim() !== '') return done;
  if (limited([`register|email|${email}`, `register|ip|${ctx.clientIp}`], LOGIN_MAX_FAILURES, LOGIN_WINDOW)) {
    return tooMany();
  }

  const errors: Record<string, string> = {};
  if (!first) errors.first_name = 'Enter your first name.';
  else if (first.length > TEXT_MAX || last.length > TEXT_MAX) {
    errors[first.length > TEXT_MAX ? 'first_name' : 'last_name'] = 'Keep this shorter, please.';
  }
  if (!isEmail(email) || email.length > 100) errors.email = 'Enter an email address like name@example.com.';
  if (Object.keys(errors).length) return invalidFields(errors);

  const existing = customerByEmail(email);
  if (existing) {
    if (!limited([`exists|${existing.id}`], 1, LOGIN_WINDOW))
      sendEmail(existing.verified ? 'exists' : 'verify', existing);
    return done;
  }
  const id = state.nextCustomerId++;
  const customer: Customer = {
    id,
    login: `pk${randomBytes(8).toString('hex')}`,
    email,
    password: randomBytes(32).toString('hex'),
    firstName: first,
    lastName: last,
    mobile: '',
    verified: false,
    marketing: b.marketing === true,
    addresses: [],
    wishlist: [],
  };
  state.customers.set(id, customer);
  sendEmail('verify', customer);
  return done;
}

function verifyLink(token: unknown): { customer: Customer; selector: string } | null {
  const m = /^([a-f0-9]{24})\.([a-f0-9]{64})$/.exec(str(token));
  if (!m) return null;
  const t = state.verifyTokens.get(m[1]!);
  if (!t || t.verifier !== m[2] || t.expires < Date.now()) return null;
  const customer = state.customers.get(t.customerId);
  return customer ? { customer, selector: m[1]! } : null;
}

const linkLimited = (ctx: Ctx) => limited([`link|ip|${ctx.clientIp}`], LINK_MAX, LOGIN_WINDOW);

function verifyCheck(ctx: Ctx): Reply {
  if (linkLimited(ctx)) return tooMany();
  const link = verifyLink(bodyObject(ctx).token);
  return link ? ok({ valid: true, email: link.customer.email }) : linkInvalid();
}

/** Choosing the password: confirms the email, joins guest orders with the same email, signs in. */
function verify(ctx: Ctx): Reply {
  if (linkLimited(ctx)) return tooMany();
  const b = bodyObject(ctx);
  const link = verifyLink(b.token);
  if (!link) return linkInvalid();
  const { customer } = link;
  const error = passwordError(str(b.password), customer);
  if (error) return invalidFields({ password: error }); // the link still works
  state.verifyTokens.delete(link.selector);
  customer.password = str(b.password);
  revokeAll(customer.id);
  let linked = 0;
  if (!customer.verified) {
    customer.verified = true;
    // wc_update_new_customer_past_orders(): guest orders with this email join the account.
    for (const order of state.orders.values()) {
      if (order.customerId === null && order.email.toLowerCase() === customer.email) {
        order.customerId = customer.id;
        linked++;
      }
    }
  }
  sendEmail('welcome', customer);
  return ok({ ...issueToken(customer.id), linked_orders: linked });
}

function forgot(ctx: Ctx): Reply {
  const email = str(bodyObject(ctx).email).trim().toLowerCase();
  if (!isEmail(email)) return invalidFields({ email: 'Enter an email address like name@example.com.' });
  if (limited([`forgot|email|${email}`, `forgot|ip|${ctx.clientIp}`], LOGIN_MAX_FAILURES, LOGIN_WINDOW)) {
    return tooMany();
  }
  const customer = customerByEmail(email);
  if (customer) sendEmail('reset', customer);
  return ok({ result: 'sent' });
}

/** check_password_reset_key(): the customer for a login and key that still work, or "link invalid". */
function resetCustomer(ctx: Ctx): Customer | Reply {
  if (linkLimited(ctx)) return tooMany();
  const b = bodyObject(ctx);
  const login = str(b.login);
  const saved = state.resetKeys.get(login);
  const customer = [...state.customers.values()].find((c) => c.login === login);
  if (!saved || !customer || saved.key !== str(b.key) || saved.expires < Date.now()) return linkInvalid();
  return customer;
}

function reset(ctx: Ctx): Reply {
  const customer = resetCustomer(ctx);
  if (!('login' in customer)) return customer;
  const password = str(bodyObject(ctx).password);
  const error = passwordError(password, customer);
  if (error) return invalidFields({ password: error });
  state.resetKeys.delete(customer.login);
  customer.password = password;
  customer.verified = true;
  revokeAll(customer.id);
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
  r.post(`${PLUGIN}/auth/register`, register);
  r.post(`${PLUGIN}/auth/verify/check`, verifyCheck);
  r.post(`${PLUGIN}/auth/verify`, verify);
  r.post(`${PLUGIN}/auth/forgot`, forgot);
  r.post(`${PLUGIN}/auth/reset/check`, (ctx) => {
    const customer = resetCustomer(ctx);
    return !('login' in customer) ? customer : ok({ valid: true });
  });
  r.post(`${PLUGIN}/auth/reset`, reset);
}
