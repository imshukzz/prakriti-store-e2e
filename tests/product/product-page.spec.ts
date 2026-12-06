import { expect, test } from '../../fixtures/test.ts';
import { productBySlug, variation } from '../../support/catalogue.ts';
import { paise, rupees } from '../../support/money.ts';
import { NOT_FOUND_HEADING, pageTitle, SETTINGS } from '../../support/test-data.ts';

const tote = productBySlug('forest-weave-tote');
const dispatch = `. Dispatches in ${SETTINGS.dispatch_time}.`;

test.describe('Product page', () => {
  test(
    'PDP-01 the heading is the bag name and the tab title is "{name} · Prakriti"',
    { tag: '@smoke' },
    async ({ page, product }) => {
      await product.goto(tote.slug);

      await expect(product.heading).toHaveText(tote.name);
      await expect(page).toHaveTitle(pageTitle(tote.name));
    },
  );

  test('PDP-02 the page opens on the first colour in stock, shown as pressed', async ({ product }) => {
    // Half-moon Bag lists Walnut (sold out) before Sand.
    const bag = productBySlug('half-moon-bag');
    await product.goto(bag.slug);

    await expect(product.colour('Sand')).toHaveAttribute('aria-pressed', 'true');
    await expect(product.colour('Walnut, sold out')).toHaveAttribute('aria-pressed', 'false');
    await expect(product.colourLegend).toHaveText('Colour: Sand');
    await expect(product.addToBag).toBeVisible();
  });

  test('PDP-03 ?colour= opens the page on that colour', async ({ product }) => {
    await product.goto(tote.slug, 'olive');

    await expect(product.colour('Olive')).toHaveAttribute('aria-pressed', 'true');
    await expect(product.colour('Forest')).toHaveAttribute('aria-pressed', 'false');
    await expect(product.colourLegend).toHaveText('Colour: Olive');
  });

  const stockCases = [
    { slug: 'forest-weave-tote', colour: 'forest', text: `In stock${dispatch}` },
    { slug: 'everyday-weave-tote', colour: 'olive', text: `Only 2 left${dispatch}` },
    { slug: 'big-haul-tote', colour: 'slate', text: `Available to pre-order${dispatch}` },
    // A sold-out colour shows its restock note and no dispatch sentence.
    { slug: 'forest-weave-tote', colour: 'sand', text: 'Sold out. Back in January.' },
  ] as const;
  for (const c of stockCases) {
    test(`PDP-04 stock line for ${c.slug} in ${c.colour}: "${c.text}"`, async ({ product }) => {
      await product.goto(c.slug, c.colour);
      await expect(product.status).toHaveText(c.text);
    });
  }

  test('PDP-05 quantity cannot go below 1 or above the stock left', async ({ product }) => {
    // Everyday Weave Tote in Olive has 2 left.
    await product.goto('everyday-weave-tote', 'olive');
    await expect(product.quantityValue).toHaveText('1');
    await expect(product.decrease).toBeDisabled();

    await product.increase.click();
    await expect(product.quantityValue).toHaveText('2');
    await expect(product.increase).toBeDisabled();
  });

  test('PDP-05 quantity stops at 10 when there is more stock', async ({ product }) => {
    expect(variation(tote.slug, 'forest').stock).toBeGreaterThan(10);
    await product.goto(tote.slug, 'forest');

    await product.setQuantity(10);
    await expect(product.quantityValue).toHaveText('10');
    await expect(product.increase).toBeDisabled();
    await expect(product.addToBag).toHaveText(`Add to bag, ${rupees(paise(tote.price) * 10)}`);
  });

  test('PDP-06 changing colour resets the quantity to 1 and keeps the URL', async ({ page, product }) => {
    await product.goto(tote.slug);
    await product.setQuantity(3);
    await expect(product.quantityValue).toHaveText('3');

    await product.colour('Olive').click();

    await expect(product.colour('Olive')).toHaveAttribute('aria-pressed', 'true');
    await expect(product.quantityValue).toHaveText('1');
    await expect(page).toHaveURL(`/products/${tote.slug}`);
  });

  test(
    'PDP-07 the Add button shows price x quantity and opens the bag drawer',
    { tag: '@smoke' },
    async ({ product, bag }) => {
      await product.goto(tote.slug);
      await expect(product.addToBag).toHaveText(`Add to bag, ${rupees(paise(tote.price))}`);

      await product.setQuantity(2);
      await expect(product.addToBag).toHaveText(`Add to bag, ${rupees(paise(tote.price) * 2)}`);

      expect((await product.add()).ok()).toBe(true);
      await expect(bag.dialog).toBeVisible();
      await expect(bag.title).toHaveText('Your bag (2)');
      await expect(bag.quantityOf(tote.name)).toHaveText('2');
    },
  );

  test('PDP-08 a sold-out colour is named "{colour}, sold out" and offers Notify me instead of Add to bag', async ({
    page,
    product,
  }) => {
    await product.goto(tote.slug);

    await product.colour('Sand, sold out').click();

    await expect(product.colourLegend).toHaveText('Colour: Sand (sold out)');
    // Styled as a heading but marked up as a <span> (NotifyMe.tsx), so it is found by its words.
    await expect(page.getByText('Sand is sold out', { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        'Leave your email and we will tell you when it is back. Or choose another colour above.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Notify me' })).toBeVisible();
    await expect(product.addToBag).toHaveCount(0);
    await expect(product.quantity).toHaveCount(0);
  });

  const badPins = [
    { input: '41100', why: '5 digits' },
    { input: '011001', why: 'starts with 0' },
    { input: 'abc', why: 'letters (dropped as typed, so empty)' },
  ];
  for (const { input, why } of badPins) {
    test(`PDP-09 the PIN check rejects ${why} with "Enter a 6-digit PIN code, like 411001."`, async ({
      product,
    }) => {
      await product.goto(tote.slug);
      await product.pinInput.fill(input);
      await product.pinCheck.click();

      await expect(product.pinMessage.getByText('Enter a 6-digit PIN code, like 411001.')).toBeVisible();
      await expect(product.pinInput).toHaveAttribute('aria-invalid', 'true');
    });
  }

  test('PDP-09 a valid PIN code shows "We deliver to {pin} in {delivery time}"', async ({ product }) => {
    await product.goto(tote.slug);
    await product.pinInput.fill('411001');
    await product.pinCheck.click();

    await expect(
      product.pinMessage.getByText(`We deliver to 411001 in ${SETTINGS.delivery_time}`),
    ).toBeVisible();
    await expect(product.pinInput).not.toHaveAttribute('aria-invalid');
  });

  test('PDP-10 the origin line names the country, the seller and "Prices include all taxes"', async ({
    page,
    product,
  }) => {
    await product.goto(tote.slug);

    await expect(product.origin).toHaveText(
      `Country of origin: ${SETTINGS.country_of_origin} · Imported and sold by ${SETTINGS.seller_name}, ` +
        `${SETTINGS.seller_location} (full address on our Contact page) · 1 unit · Prices include all taxes`,
    );
    await expect(product.origin.getByRole('link', { name: 'Contact page' })).toHaveAttribute(
      'href',
      '/contact',
    );
    await expect(page.getByText('Made in India')).toHaveCount(0);
  });

  test('PDP-11 an unknown product slug answers HTTP 404', async ({ page, product }) => {
    const response = await product.goto('no-such-bag');

    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(NOT_FOUND_HEADING);
  });

  test('PDP-12 a hidden bag is not in the shop but opens by its link', async ({ product, shop }) => {
    const hidden = productBySlug('studio-reserve-tote');
    expect(hidden.visibility).toBe('hidden');

    const response = await product.goto(hidden.slug);
    expect(response?.status()).toBe(200);
    await expect(product.heading).toHaveText(hidden.name);

    await shop.goto('/shop?page=3');
    await expect(shop.card(hidden.name)).toHaveCount(0);
  });

  test('PDP-14 the main product photo loads through next/image', async ({ page, product }) => {
    const photo = page.waitForResponse(
      (r) => r.url().includes('/_next/image') && r.request().resourceType() === 'image',
    );
    await product.goto(tote.slug);

    const response = await photo;
    expect(response.status(), 'next/image fetched the photo from the fake WordPress').toBe(200);
    await expect(product.mainPhoto).toHaveAttribute('alt', `${tote.name} in Forest`);
    await expect
      .poll(() => product.mainPhoto.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
      .toBeGreaterThan(0);
  });
});
