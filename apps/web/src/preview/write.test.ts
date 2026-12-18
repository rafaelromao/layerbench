import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { BUNDLED_LAYOUTS } from '@layerbench/core';
import sharp from 'sharp';
import { describe, it } from 'vitest';
import { readCommunity } from '../community/community.js';
import { buildCatalog, enforceBudget, type Manifest } from './catalog.js';
import { pagesServer, verifyServed, writeFiles } from './site.js';

/**
 * Writes the catalog of social previews and public pages, `pnpm catalog` (README → Develop). It reads
 * the built app (`PREVIEW_DIST`), the accepted community documents (`PREVIEW_DATA`, a checkout of
 * `layerbench-data`) and the last publication (`PREVIEW_SITE`, for the images that need no new
 * drawing), and writes the complete site to `PREVIEW_OUT`, a copy of the app with the catalog in it,
 * after checking its budget and serving it as Pages would. Nothing is published from here.
 */
const run = process.env.CATALOG === '1';
const SITE_BUDGET = 700_000_000;

function size(dir: string): number {
  return readdirSync(dir, { withFileTypes: true }).reduce(
    (sum, e) =>
      sum + (e.isDirectory() ? size(join(dir, e.name)) : statSync(join(dir, e.name)).size),
    0,
  );
}

function fontFingerprint(): string {
  try {
    const hash = createHash('sha256');
    const fonts = ['DejaVu Sans', 'DejaVu Sans:bold', 'DejaVu Sans Mono', 'DejaVu Sans Mono:bold'];
    for (const font of fonts) {
      const file = execFileSync('fc-match', ['-f', '%{file}', font]).toString();
      hash.update(readFileSync(file));
    }
    return hash.digest('hex').slice(0, 16);
  } catch {
    throw new Error('DejaVu Sans is needed to draw the cards: install fonts-dejavu-core');
  }
}

describe.skipIf(!run)('write the catalog', () => {
  it('builds, checks and writes the site', { timeout: 30 * 60_000 }, async () => {
    const env = (name: string) => {
      const v = process.env[name];
      if (!v) throw new Error(`Set ${name}`);
      return v;
    };
    const dist = resolve(env('PREVIEW_DIST'));
    const out = resolve(env('PREVIEW_OUT'));
    const data = resolve(env('PREVIEW_DATA'));
    const siteUrl = process.env.PREVIEW_URL ?? 'https://layerbench.github.io';
    const previousSite = process.env.PREVIEW_SITE ? resolve(process.env.PREVIEW_SITE) : null;
    // The generic card is the app's own (`public/preview/default.png`), and every page may fall back to it.
    if (!existsSync(join(dist, 'preview', 'default.png')))
      throw new Error('The build has no generic preview');
    const started = Date.now();

    const community = await readCommunity(async (file) =>
      JSON.parse(readFileSync(join(data, 'community', file), 'utf8')),
    );
    const manifestFile = previousSite && join(previousSite, 'preview', 'manifest.json');
    const previous =
      previousSite && manifestFile && existsSync(manifestFile)
        ? {
            manifest: JSON.parse(readFileSync(manifestFile, 'utf8')) as Manifest,
            read: (path: string) => {
              const file = join(previousSite, path);
              return existsSync(file) ? new Uint8Array(readFileSync(file)) : undefined;
            },
          }
        : undefined;

    const catalog = await buildCatalog({
      bundled: BUNDLED_LAYOUTS,
      community,
      shell: readFileSync(join(dist, 'index.html'), 'utf8'),
      siteUrl,
      render: async (svg) =>
        new Uint8Array(
          await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true }).toBuffer(),
        ),
      fonts: fontFingerprint(),
      revisions: { app: env('PREVIEW_APP_REVISION'), community: env('PREVIEW_DATA_REVISION') },
      // Promotion is the cleanup's move of a file out of the data branch: the IDs it moved.
      promoted: (process.env.PREVIEW_PROMOTED ?? '').split(',').filter(Boolean),
      previous,
    });
    const millis = Date.now() - started;
    const stats = enforceBudget(catalog.files, millis);

    rmSync(out, { recursive: true, force: true });
    cpSync(dist, out, { recursive: true });
    writeFiles(out, catalog.files);
    const total = size(out);
    if (total > SITE_BUDGET)
      throw new Error(`The site is ${total} bytes, over its ${SITE_BUDGET} byte budget`);

    const server = pagesServer(out);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('no port');
      const pages = await verifyServed(
        `http://127.0.0.1:${address.port}`,
        siteUrl,
        catalog.manifest,
      );
      const report = {
        ...stats,
        siteBytes: total,
        millis,
        pages,
        rendered: catalog.rendered,
        reused: catalog.reused,
      };
      console.log(`catalog ${JSON.stringify(report)}`);
      if (process.env.PREVIEW_REPORT)
        writeFileSync(process.env.PREVIEW_REPORT, `${JSON.stringify(report)}\n`);
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});
