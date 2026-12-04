#!/usr/bin/env node
/**
 * Exports public presentations to PDF, one page per slide, by printing the
 * app's print view (/print/<slug>) with headless Chrome.
 *
 * Usage:
 *   node scripts/export-pdf.js                 # all public presentations
 *   node scripts/export-pdf.js <slug>...       # only the given presentations
 *
 * Options:
 *   --base-url <url>   running RZPresenter instance (default: http://localhost:$PORT,
 *                      with PORT from the environment or .env like the server, else 3000)
 *   --out <dir>        output directory (default: ../pdf next to this project)
 *
 * The server must be running and serve a current frontend build
 * (`npm run build && npm start`). Files are written as <slug>.pdf.
 */

import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

// Upper bound for one deck to load all its images and settle its layout.
const READY_TIMEOUT_MS = 120_000;

const { values: options, positionals: slugFilter } = parseArgs({
  options: {
    'base-url': { type: 'string', default: `http://localhost:${process.env.PORT || '3000'}` },
    out: { type: 'string', default: path.resolve(PROJECT_ROOT, '..', 'pdf') },
  },
  allowPositionals: true,
});

const baseUrl = options['base-url'].replace(/\/+$/, '');
const outDir = path.resolve(options.out);

async function fetchPublicPresentations() {
  const url = `${baseUrl}/api/public/presentations`;
  let res;
  try {
    res = await fetch(url);
  } catch (err) {
    throw new Error(`Cannot reach RZPresenter at ${baseUrl} — is the server running? (${err.message})`);
  }
  if (!res.ok) throw new Error(`GET ${url} failed with HTTP ${res.status}`);
  return res.json();
}

async function exportPresentation(browser, presentation) {
  const page = await browser.newPage();
  try {
    await page.goto(`${baseUrl}/print/${encodeURIComponent(presentation.slug)}`);

    // The print view reports when every slide has its final layout.
    const deck = await page.waitForSelector('.print-deck:not([data-state="loading"])', { timeout: READY_TIMEOUT_MS });
    const state = await deck.evaluate((el) => el.dataset.state);
    if (state !== 'ready') throw new Error(`print view reported "${state}"`);

    const { slideCount, brokenImages } = await page.evaluate(() => ({
      slideCount: document.querySelectorAll('.print-page').length,
      brokenImages: Array.from(document.images)
        .filter((img) => img.naturalWidth === 0)
        .map((img) => img.getAttribute('src')),
    }));
    if (slideCount === 0) throw new Error('presentation has no slides');
    if (brokenImages.length > 0) throw new Error(`images failed to load: ${brokenImages.join(', ')}`);

    const file = path.join(outDir, `${presentation.slug}.pdf`);
    await page.pdf({
      path: file,
      preferCSSPageSize: true, // page size comes from the print view's @page rule
      printBackground: true,
      outline: true, // bookmarks from the slide headings
    });
    return { file, slideCount };
  } finally {
    await page.close();
  }
}

// Returns whether every requested presentation was exported.
async function main() {
  const available = await fetchPublicPresentations();
  const unknownSlugs = slugFilter.filter((slug) => !available.some((p) => p.slug === slug));
  if (unknownSlugs.length > 0) {
    throw new Error(`No public presentation with slug: ${unknownSlugs.join(', ')}`);
  }
  const presentations = slugFilter.length === 0
    ? available
    : available.filter((p) => slugFilter.includes(p.slug));
  if (presentations.length === 0) throw new Error('There are no public presentations to export.');

  fs.mkdirSync(outDir, { recursive: true });

  let failed = false;
  const browser = await puppeteer.launch();
  try {
    for (const presentation of presentations) {
      try {
        const { file, slideCount } = await exportPresentation(browser, presentation);
        console.log(`Exported: ${path.relative(process.cwd(), file)} (${slideCount} slides)`);
      } catch (err) {
        failed = true;
        console.error(`Failed: ${presentation.slug} — ${err.message}`);
      }
    }
  } finally {
    await browser.close();
  }

  return !failed;
}

try {
  if (!(await main())) process.exitCode = 1;
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
