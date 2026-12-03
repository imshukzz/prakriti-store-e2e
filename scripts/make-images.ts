/**
 * Makes the fake shop's product photos: one solid-colour JPEG per colour, 800 x 1000, each well under 20 KB.
 * Run once with `npm run images`; the files are committed. Uses Playwright's Chromium to draw them, so no
 * image library is needed.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { COLOURS } from '../mock-wp/fixtures/catalogue.ts';

const OUT = join(import.meta.dirname, '..', 'mock-wp', 'fixtures', 'images');
const MAX_BYTES = 20 * 1024;

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const colour of Object.values(COLOURS)) {
    const dataUrl = await page.evaluate((hex) => {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 1000;
      const g = canvas.getContext('2d')!;
      g.fillStyle = hex;
      g.fillRect(0, 0, 800, 1000);
      return canvas.toDataURL('image/jpeg', 0.8);
    }, colour.hex);
    const bytes = Buffer.from(dataUrl.split(',')[1]!, 'base64');
    if (bytes.length > MAX_BYTES) throw new Error(`${colour.slug}.jpg is ${bytes.length} bytes`);
    await writeFile(join(OUT, `${colour.slug}.jpg`), bytes);
    console.log(`${colour.slug}.jpg  ${bytes.length} bytes`);
  }
} finally {
  await browser.close();
}
