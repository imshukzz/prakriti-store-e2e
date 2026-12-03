/**
 * The fake WordPress + WooCommerce. Start it with `npm run mock`; Playwright starts it on its own.
 *
 *   /wp-json/wc/store/v1/*   WooCommerce Store API (BFF secret required: 403 prakriti_bff_required)
 *   /wp-json/prakriti/v1/*   prakriti-headless routes (BFF secret required: 401 rest_forbidden, as WordPress
 *                            answers a failed permission check)
 *   /wp-content/uploads/e2e/ product photos
 *   /__test/*                test control, only with the x-test-control header
 */
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { basename, join } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { BFF_SECRET, MOCK_PORT, TEST_CONTROL_HEADER } from '../support/env.ts';
import { Router, wpError, type Ctx, type Reply } from './http.ts';
import { accountRoutes } from './routes/account.ts';
import { authRoutes } from './routes/auth.ts';
import { checkoutRoutes } from './routes/checkout.ts';
import { contentRoutes } from './routes/content.ts';
import { razorpayRoutes } from './routes/razorpay.ts';
import { storeApiRoutes } from './routes/store-api.ts';
import { testControlRoutes } from './routes/test-control.ts';
import { state } from './state.ts';

const IMAGES = join(import.meta.dirname, 'fixtures', 'images');
const MAX_CALLS = 5000;

const wordpress = new Router();
storeApiRoutes(wordpress);
authRoutes(wordpress);
accountRoutes(wordpress);
checkoutRoutes(wordpress);
razorpayRoutes(wordpress);
contentRoutes(wordpress);

const control = new Router();
testControlRoutes(control);

const header = (req: IncomingMessage, name: string) => {
  const v = req.headers[name];
  return (Array.isArray(v) ? v[0] : v) ?? null;
};

function hasBffSecret(req: IncomingMessage): boolean {
  const given = Buffer.from(header(req, 'x-prakriti-bff') ?? '');
  const expected = Buffer.from(BFF_SECRET);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function send(res: ServerResponse, reply: Reply): void {
  const status = reply.status ?? 200;
  const headers: Record<string, string> = { ...reply.headers };
  if (reply.body === undefined) {
    res.writeHead(status, headers).end();
    return;
  }
  headers['Content-Type'] = 'application/json; charset=UTF-8';
  res.writeHead(status, headers).end(JSON.stringify(reply.body));
}

const noRoute = () =>
  wpError('rest_no_route', 'No route was found matching the URL and request method.', 404);

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://mock');
  const path = decodeURIComponent(url.pathname);
  const method = req.method ?? 'GET';

  if (method === 'GET' && path.startsWith('/wp-content/uploads/e2e/')) {
    try {
      const file = await readFile(join(IMAGES, basename(path)));
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' }).end(file);
    } catch {
      res.writeHead(404).end();
    }
    return;
  }

  const bff = hasBffSecret(req);
  const bearer = header(req, 'authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? null;
  const ctx: Ctx = {
    method,
    path,
    query: url.searchParams,
    body: await readBody(req),
    headers: req.headers,
    params: {},
    // WordPress trusts X-Prakriti-Client-IP only together with the BFF secret.
    clientIp: (bff && header(req, 'x-prakriti-client-ip')) || req.socket.remoteAddress || 'unknown',
    bearer,
    cartToken: header(req, 'cart-token'),
  };

  if (path.startsWith('/__test/')) {
    // Health is open so Playwright's webServer check (which cannot send headers) can poll it.
    const allowed = header(req, TEST_CONTROL_HEADER) === '1' || path === '/__test/health';
    const found = allowed ? control.match(method, path) : null;
    send(res, found ? await found.handler({ ...ctx, params: found.params }) : noRoute());
    return;
  }

  let reply: Reply;
  const lower = path.toLowerCase();
  // The Store API lock and the member routes' permission check answer 403 prakriti_bff_required; the other
  // plugin routes use a plain permission callback, which WordPress answers with 401 rest_forbidden.
  const member = ['/wp-json/prakriti/v1/account', '/wp-json/prakriti/v1/reviews'].some((p) =>
    lower.startsWith(p),
  );
  if ((lower.startsWith('/wp-json/wc/store') || member) && !bff) {
    reply = wpError('prakriti_bff_required', 'This API is not available.', 403);
  } else if (lower.startsWith('/wp-json/prakriti/v1') && !bff) {
    reply = wpError('rest_forbidden', 'Sorry, you are not allowed to do that.', 401);
  } else {
    const forced = state.failNext.findIndex((f) => lower.endsWith(f.route));
    if (forced >= 0) {
      const [f] = state.failNext.splice(forced, 1);
      reply = wpError('mock_forced_failure', 'Forced failure for a test.', f!.status);
    } else {
      const found = wordpress.match(method, path);
      reply = found ? await found.handler({ ...ctx, params: found.params }) : noRoute();
    }
  }

  state.calls.push({
    at: new Date().toISOString(),
    method,
    path,
    query: url.search,
    status: reply.status ?? 200,
    clientIp: header(req, 'x-prakriti-client-ip'),
    hasBffSecret: bff,
    hasCartToken: Boolean(ctx.cartToken),
    hasBearer: Boolean(bearer),
    body: ctx.body,
  });
  if (state.calls.length > MAX_CALLS) state.calls.splice(0, state.calls.length - MAX_CALLS);
  if (process.env.MOCK_LOG === '1') console.log(`${reply.status ?? 200} ${method} ${path}${url.search}`);
  send(res, reply);
}

const server = createServer((req, res) => {
  handle(req, res).catch((error: unknown) => {
    console.error('[mock-wp]', error);
    send(res, wpError('internal_server_error', 'The mock failed.', 500));
  });
});

// Short keep-alive, like WordPress: the storefront's client is built for servers that close idle sockets.
server.keepAliveTimeout = 4000;
server.listen(MOCK_PORT, '127.0.0.1', () => {
  console.log(`mock-wp listening on http://127.0.0.1:${MOCK_PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
