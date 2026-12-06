import { expect, test } from '../../fixtures/test.ts';
import { featured, names, withColour } from '../../support/catalogue.ts';

test.describe('Search', () => {
  test('SHOP-13 the overlay stays idle for 1 character and shows live results from 2', async ({ search }) => {
    await search.page.goto('/shop');
    await search.open();
    await expect(search.popular).toBeVisible();

    await search.input.fill('s');
    // Below 2 characters nothing is searched: the idle panel stays.
    await expect(search.popular).toBeVisible();
    await expect(search.resultCount).toHaveCount(0);

    await search.input.fill('sl');
    await expect(search.resultCount).toBeVisible();
    await expect(search.popular).toBeHidden();
    await expect(search.results.first()).toBeVisible();
  });

  test('SHOP-14 Enter in the overlay goes to /search?q=', async ({ page, search }) => {
    await page.goto('/shop');
    await search.open();
    await search.input.fill('tote');
    await search.input.press('Enter');

    await expect(page).toHaveURL('/search?q=tote');
    await expect(search.dialog).toBeHidden();
  });

  test('SHOP-15 the search page headings use curly quotes: Results for “{q}” and No results for “{q}”', async ({
    page,
  }) => {
    const heading = page.getByRole('heading', { level: 1 });

    // The page lowercases and tidies the query (src/lib/catalog/search.ts normaliseQuery).
    await page.goto('/search?q=Olive%20Tote');
    await expect(heading).toHaveText('Results for “olive tote”');

    await page.goto('/search?q=zzzz');
    await expect(heading).toHaveText('No results for “zzzz”');
    await expect(page.getByRole('heading', { name: 'Nothing matched your search' })).toBeVisible();
  });

  test('SHOP-16 synonyms: "green" finds the olive and forest bags', async ({ page }) => {
    const expected = withColour('olive', 'forest');
    await page.goto('/search?q=green');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Results for “green”');
    await expect(page.getByText(`${expected.length} bags found`)).toBeVisible();
    // Every hit scores the same (one colour match), so they come in catalogue order.
    await expect(page.getByRole('article').getByRole('link')).toHaveText(names(featured(expected)));
  });

  test('SHOP-17 recent searches keep the last 5, newest first', async ({ page, search }) => {
    const queries = ['tote', 'olive', 'leather', 'travel', 'sling', 'duffel'];
    const newest = () =>
      page.evaluate(
        () => (JSON.parse(window.localStorage.getItem('pk_recent_searches') ?? '[]') as string[])[0],
      );
    for (const q of queries) {
      await page.goto(`/search?q=${q}`);
      // The page saves the search in an effect after hydration, which can come after the load event. Leaving
      // sooner would abort the page and drop the search (seen under full parallel load).
      await expect.poll(newest).toBe(q);
    }

    await search.open();
    await expect(search.recent).toBeVisible();
    await expect(search.recentChips()).toHaveText(queries.slice(1).reverse());

    const stored = await page.evaluate(() => window.localStorage.getItem('pk_recent_searches'));
    expect(JSON.parse(stored ?? '[]')).toEqual(queries.slice(1).reverse());
  });
});
