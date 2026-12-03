/** Policy pages (/legal/{doc}). Short test texts in the shape prakriti-headless sends. */
type LegalDoc = 'terms' | 'privacy' | 'cookies';

const page = (doc: LegalDoc, title: string, sections: { id: string; title: string; text: string }[]) => ({
  doc,
  title,
  html: sections.map((s) => `<h2 id="${s.id}">${s.title}</h2><p>${s.text}</p>`).join(''),
  sections: sections.map(({ id, title: t }) => ({ id, title: t })),
  updated: '2026-11-01',
  version: '1.0',
  draft: false,
});

export const LEGAL: Record<LegalDoc, ReturnType<typeof page>> = {
  terms: page('terms', 'Terms and conditions', [
    { id: 'about', title: 'About these terms', text: 'Test terms for the end-to-end suite.' },
    { id: 'orders', title: 'Orders', text: 'Orders are paid online and delivered within India.' },
  ]),
  privacy: page('privacy', 'Privacy policy', [
    { id: 'data', title: 'What we keep', text: 'Test privacy text for the end-to-end suite.' },
  ]),
  cookies: page('cookies', 'Cookie policy', [
    { id: 'essential', title: 'Essential cookies', text: 'Test cookie text for the end-to-end suite.' },
  ]),
};
