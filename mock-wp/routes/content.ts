/**
 * Store settings, page texts, FAQ and policies (prakriti-headless includes/settings.php, content.php,
 * faq.php, legal.php), and the storefront's error reports (includes/errors.php).
 */
import { LEGAL } from '../fixtures/legal.ts';
import { SETTINGS } from '../fixtures/settings.ts';
import { ok, wpError, type Router } from '../http.ts';

const PLUGIN = '/wp-json/prakriti/v1';
const PAGES = ['home', 'about', 'materials', 'help', 'shipping', 'returns', 'contact', 'bulk'];

export function contentRoutes(r: Router): void {
  r.get(`${PLUGIN}/settings`, () => ok({ settings: SETTINGS }));

  // Empty fields: the storefront's readers fall back to the design's texts (src/lib/content/pages.ts).
  r.get(`${PLUGIN}/content/:page`, (ctx) =>
    PAGES.includes(ctx.params.page ?? '')
      ? ok({ page: ctx.params.page, fields: {} })
      : wpError('prakriti_content_unknown', 'Unknown page.', 404),
  );

  r.get(`${PLUGIN}/faq`, () => ok({ topics: [] }));

  r.get(`${PLUGIN}/legal/:doc`, (ctx) => {
    const doc = LEGAL[ctx.params.doc as keyof typeof LEGAL];
    return doc ? ok(doc) : wpError('prakriti_legal_unknown', 'Unknown policy.', 404);
  });

  r.post(`${PLUGIN}/storefront/errors`, () => ok({ logged: true }));
}
