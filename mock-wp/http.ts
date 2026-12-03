/**
 * A small router with WordPress's habits: JSON in and out, errors as { code, message, data: { status } },
 * and routes matched without regard to letter case (WordPress does the same).
 */
import type { IncomingHttpHeaders } from 'node:http';

export type Ctx = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  headers: IncomingHttpHeaders;
  params: Record<string, string>;
  /** X-Prakriti-Client-IP, which WordPress trusts only together with the BFF secret. */
  clientIp: string;
  bearer: string | null;
  cartToken: string | null;
};

export type Reply = { status?: number; body?: unknown; headers?: Record<string, string> };
export type Handler = (ctx: Ctx) => Reply | Promise<Reply>;

export const ok = (body: unknown, headers?: Record<string, string>): Reply => ({
  status: 200,
  body,
  headers,
});

/** A WP_Error as the REST API sends it. */
export function wpError(
  code: string,
  message: string,
  status: number,
  data: Record<string, unknown> = {},
): Reply {
  return { status, body: { code, message, data: { status, ...data } } };
}

type Route = { method: string; pattern: RegExp; keys: string[]; handler: Handler };

export class Router {
  private routes: Route[] = [];

  add(method: string, path: string, handler: Handler): this {
    const keys: string[] = [];
    const source = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:(\w+)/g, (_, key: string) => {
      keys.push(key);
      return '([^/]+)';
    });
    this.routes.push({ method, pattern: new RegExp(`^${source}/?$`, 'i'), keys, handler });
    return this;
  }

  get = (path: string, handler: Handler) => this.add('GET', path, handler);
  post = (path: string, handler: Handler) => this.add('POST', path, handler);
  put = (path: string, handler: Handler) => this.add('PUT', path, handler);
  patch = (path: string, handler: Handler) => this.add('PATCH', path, handler);
  delete = (path: string, handler: Handler) => this.add('DELETE', path, handler);

  /** The handler for a request, or null. A path known under another method answers 404 like WordPress. */
  match(method: string, path: string): { handler: Handler; params: Record<string, string> } | null {
    for (const route of this.routes) {
      if (route.method !== method) continue;
      const m = route.pattern.exec(path);
      if (!m) continue;
      const params: Record<string, string> = {};
      route.keys.forEach((key, i) => (params[key] = decodeURIComponent(m[i + 1] ?? '')));
      return { handler: route.handler, params };
    }
    return null;
  }
}

/** Reads `name[]` style repeated query parameters. */
export const listParam = (q: URLSearchParams, name: string): string[] => [
  ...q.getAll(name),
  ...q.getAll(`${name}[]`),
];

export const bodyObject = (ctx: Ctx): Record<string, unknown> =>
  ctx.body && typeof ctx.body === 'object' && !Array.isArray(ctx.body)
    ? (ctx.body as Record<string, unknown>)
    : {};

export const str = (v: unknown): string => (typeof v === 'string' ? v : '');
export const int = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^-?\d+$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) ? n : null;
};
