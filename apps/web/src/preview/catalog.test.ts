import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BUNDLED_LAYOUTS,
  type Layout,
  parsePublicPath,
  publishedComparePath,
  publishedLayoutPath,
} from '@layerbench/core';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import type { CommunityRead } from '../community/community.js';
import {
  buildCatalog,
  type CatalogInput,
  comparisonImageKey,
  enforceBudget,
  layoutFingerprint,
} from './catalog.js';
import { publicAliases, publicEntries, resolvePublic } from './resolve.js';
import { manifestPaths, pagesServer, verifyServed, writeFiles } from './site.js';

const SHELL = `<!doctype html><html><head><meta charset="UTF-8" />
<title>LayerBench</title>
<meta name="description"
  content="generic" />
<meta property="og:image" content="https://layerbench.github.io/og-preview-v2.jpg" />
<meta name="twitter:image" content="https://layerbench.github.io/og-preview-v2.jpg" />
<meta name="viewport" content="width=device-width" /></head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>`;
const SITE = 'https://layerbench.github.io';

const [first, second] = BUNDLED_LAYOUTS as [Layout, Layout];
const community = (id: string, over: Partial<Layout> = {}): CommunityRead => ({
  id,
  status: 'read',
  layout: { ...first, id, name: `Night <Owl> & "co"`, author: "O'Neil", ...over },
});

const fakeRender = async (svg: string) =>
  new TextEncoder().encode(`PNG:${svg.length}:${svg.slice(-200)}`);
const base = (over: Partial<CatalogInput> = {}): CatalogInput => ({
  bundled: [first, second],
  community: [community('night')],
  shell: SHELL,
  siteUrl: SITE,
  render: fakeRender,
  fonts: 'f1',
  revisions: { app: 'app1', community: 'data1' },
  ...over,
});

describe('catalog', () => {
  it('makes every image and ordered page for bundled and community layouts, deterministically', async () => {
    const a = await buildCatalog(base());
    const b = await buildCatalog(base());
    expect([...b.files.keys()]).toEqual([...a.files.keys()]);
    for (const [k, v] of a.files) expect(b.files.get(k)).toEqual(v);
    const ids = [first.id, second.id, 'community:night'];
    expect(a.manifest.layouts).toEqual(ids);
    // 1 generic + 3 layouts + 6 unordered pairs (3 self), and 3 + 9 pages.
    expect(Object.keys(a.manifest.images)).toHaveLength(3 + 6);
    expect(a.manifest.pages).toBe(3 + 9);
    expect(a.files.has('layout/community:night/index.html')).toBe(true);
    expect(a.files.has(`compare/${second.id}/${first.id}/index.html`)).toBe(true);
    expect(a.files.has('preview/layout/community~3Anight.png')).toBe(true);
  });

  it('shares one comparison image between both orders, and keeps each order its own page', async () => {
    const c = await buildCatalog(base());
    const ab = c.files.get(`compare/${first.id}/${second.id}/index.html`) as string;
    const ba = c.files.get(`compare/${second.id}/${first.id}/index.html`) as string;
    const image = (html: string) => /og:image" content="([^"]+)"/.exec(html)?.[1];
    expect(image(ab)).toBe(image(ba));
    expect(ab).toContain(`href="${SITE}/compare/${first.id}/${second.id}/"`);
    expect(ba).toContain(`href="${SITE}/compare/${second.id}/${first.id}/"`);
    expect(ab).not.toContain('?');
    const self = c.files.get(`compare/${first.id}/${first.id}/index.html`) as string;
    expect(self).toContain(`${first.name} vs ${first.name}`);
  });

  it('exposes escaped metadata and absolute HTTPS images before JavaScript, keeping the app shell', async () => {
    const c = await buildCatalog(base());
    const html = c.files.get('layout/community:night/index.html') as string;
    expect(html).toContain('<title>Night &lt;Owl&gt; &amp; &quot;co&quot; — LayerBench</title>');
    expect(html).toContain('by O&#39;Neil');
    expect(html).not.toContain('og-preview-v2.jpg');
    expect(html).not.toContain('content="generic"');
    expect(html).toContain(`og:image" content="${SITE}/preview/layout/community~3Anight.png"`);
    expect(html).toContain('twitter:card" content="summary_large_image"');
    expect(html).toContain('<script type="module" src="/assets/app.js"></script>');
    expect(html).toContain('name="viewport"');
    expect(html).not.toMatch(/http-equiv="refresh"/);
  });

  it('uses full panels for singles and paired panels for both comparison orders', async () => {
    const drawings: string[] = [];
    const render = async (svg: string) => {
      drawings.push(svg);
      return fakeRender(svg);
    };
    await buildCatalog(base({ render }));
    const singles = drawings.filter((svg) => svg.includes('width="1136"'));
    const pairs = drawings.filter((svg) => svg.includes('>vs</text>'));
    expect(singles).toHaveLength(3);
    expect(pairs).toHaveLength(6);
    for (const svg of pairs) expect(svg.match(/width="560"/g)).toHaveLength(2);
    for (const svg of drawings) {
      expect(svg).toContain('Keyboard layout analyzer for complex keymaps');
      expect(svg).toContain('fill="#363c44"');
    }
    expect(singles.join('')).toContain('Night &lt;Owl&gt; &amp; &quot;co&quot;');
  });

  it('renders real 1200x630 PNGs with an illustration and the brand', async () => {
    const real = async (svg: string) =>
      new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer());
    const c = await buildCatalog(base({ render: real }));
    for (const [path, content] of c.files) {
      if (!path.endsWith('.png')) continue;
      const meta = await sharp(content as Uint8Array).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(['png', 1200, 630]);
    }
  });

  it('reuses images by fingerprint, and invalidates on layout, template and font changes', async () => {
    const first1 = await buildCatalog(base());
    const read = (p: string) => first1.files.get(p.slice(1)) as Uint8Array;
    const previous = { manifest: first1.manifest, read };
    const same = await buildCatalog(base({ previous }));
    expect(same.rendered).toBe(0);
    expect(same.reused).toBe(9);

    const edited = { ...second, name: `${second.name} v2` };
    const changed = await buildCatalog(base({ bundled: [first, edited], previous }));
    // The edited layout's image and the three comparisons that show it.
    expect(changed.rendered).toBe(1 + 3);

    expect((await buildCatalog(base({ fonts: 'f2', previous }))).rendered).toBe(9);
    expect(layoutFingerprint(first, { fonts: 'a' })).not.toBe(
      layoutFingerprint(first, { fonts: 'b' }),
    );
  });

  it('leaves no page or image for a removed layout, and fails rather than treat unread as removed', async () => {
    const withCommunity = await buildCatalog(base());
    const removed = await buildCatalog(base({ community: [] }));
    expect([...removed.files.keys()].some((k) => k.includes('night'))).toBe(false);
    expect(Object.keys(removed.manifest.images).length).toBeLessThan(
      Object.keys(withCommunity.manifest.images).length,
    );
    await expect(
      buildCatalog(base({ community: [{ id: 'night', status: 'unread' }] })),
    ).rejects.toThrow(/could not be read/);
    // An invalid document is not published and does not fail the build.
    expect(
      (await buildCatalog(base({ community: [{ id: 'bad', status: 'invalid' }] }))).manifest
        .layouts,
    ).toEqual([first.id, second.id]);
  });
});

describe('aliases and promotion', () => {
  const entries = publicEntries([first, second], [community('night')]);

  it('keeps a promoted community ID valid and never substitutes another layout', async () => {
    const promoted = publicEntries([first, { ...second, id: 'night' }], []);
    const aliases = publicAliases(promoted, ['night', 'gone']);
    expect(aliases).toEqual({ 'community:night': 'night' });
    expect(resolvePublic('community:night', promoted, aliases)?.id).toBe('night');
    expect(resolvePublic('community:gone', promoted, aliases)).toBeNull();
    expect(resolvePublic('community:night', entries, {})?.id).toBe('community:night');
    // An alias never shadows a layout that exists, and a dangling target is dropped.
    expect(
      publicAliases(entries, [], { [first.id as string]: second.id as string, x: 'nothing' }),
    ).toEqual({});
    expect(resolvePublic(`${first.name}`, entries, {})).toBeNull();
  });

  it('carries promotions forward from the last publication, and drops them on removal', async () => {
    const before = await buildCatalog(base());
    const previous = { manifest: before.manifest, read: () => undefined };
    const promoted = await buildCatalog(
      base({ bundled: [first, { ...second, id: 'night' }], community: [], previous }),
    );
    expect(promoted.manifest.aliases).toEqual({ 'community:night': 'night' });
    const again = await buildCatalog(
      base({
        bundled: [first, { ...second, id: 'night' }],
        community: [],
        previous: { manifest: promoted.manifest, read: () => undefined },
      }),
    );
    expect(again.manifest.aliases).toEqual({ 'community:night': 'night' });
    const removed = await buildCatalog(
      base({
        bundled: [first, second],
        community: [],
        previous: { manifest: promoted.manifest, read: () => undefined },
      }),
    );
    expect(removed.manifest.aliases).toEqual({});
    expect(removed.files.has('layout/community:night/index.html')).toBe(false);
  });

  it('publishes alias pages with the target card, beyond the primary pages', async () => {
    const c = await buildCatalog(
      base({ bundled: [first, { ...second, id: 'night' }], community: [], promoted: ['night'] }),
    );
    expect(c.manifest.aliases).toEqual({ 'community:night': 'night' });
    expect(c.manifest.pages).toBe(2 + 4);
    const alias = c.files.get('layout/community:night/index.html') as string;
    expect(alias).toContain(
      'og:image" content="https://layerbench.github.io/preview/layout/night.png"',
    );
    expect(alias).toContain('href="https://layerbench.github.io/layout/community:night/"');
    expect(c.files.has(`compare/community:night/${first.id}/index.html`)).toBe(true);
  });
});

describe('readiness and budget', () => {
  it('lists only published pages for the app, never for a missing manifest', async () => {
    const { manifest } = await buildCatalog(base());
    const ref = (id: string) => {
      const parsed = parsePublicPath(`/layout/${id}/`);
      if (parsed?.route !== 'layout') throw new Error(id);
      return parsed.ref;
    };
    const a = ref(first.id as string);
    const b = ref('community:night');
    expect(publishedLayoutPath(manifest, a)).toBe(`/layout/${first.id}/`);
    expect(publishedComparePath(manifest, b, a)).toBe(`/compare/community:night/${first.id}/`);
    expect(publishedComparePath(manifest, b, ref('community:other'))).toBeNull();
    expect(publishedLayoutPath(null, a)).toBeNull();
  });

  it('gives both orders of a pair one unambiguous image key', () => {
    expect(comparisonImageKey('a--b', 'c')).toBe(comparisonImageKey('c', 'a--b'));
    expect(comparisonImageKey('a--b', 'c')).not.toBe(comparisonImageKey('a', 'b--c'));
    expect(comparisonImageKey('community:a', 'a')).not.toBe(comparisonImageKey('a', 'a'));
  });

  it('fails safely over its budget', async () => {
    const { files } = await buildCatalog(base());
    expect(() => enforceBudget(files, 1)).not.toThrow();
    expect(() => enforceBudget(files, 1, { maxBytes: 10, maxFiles: 1e6, maxMillis: 1e6 })).toThrow(
      /bytes/,
    );
    expect(() => enforceBudget(files, 1, { maxBytes: 1e9, maxFiles: 2, maxMillis: 1e6 })).toThrow(
      /files/,
    );
    expect(() => enforceBudget(files, 9, { maxBytes: 1e9, maxFiles: 1e6, maxMillis: 1 })).toThrow(
      /ms/,
    );
  });
});

describe('a Pages-shaped deployment', () => {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('serves every page and image with the right status, type and trailing-slash handling', async () => {
    const real = async (svg: string) =>
      new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer());
    const c = await buildCatalog(base({ render: real, promoted: [] }));
    writeFiles(dir, c.files);
    writeFiles(
      dir,
      new Map<string, string | Uint8Array>([
        ['index.html', SHELL],
        ['analyze/index.html', SHELL],
        // The generic card is the app's own, from `public/preview`.
        [
          'preview/default.png',
          await real('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'),
        ],
      ]),
    );
    const server = pagesServer(dir);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('no port');
      const origin = `http://127.0.0.1:${address.port}`;
      expect(await verifyServed(origin, SITE, c.manifest)).toBe(manifestPaths(c.manifest).length);
      // Ordinary routes and the homepage, snapshots included, keep the generic shell and image.
      for (const path of ['/', '/?share=abc123', '/analyze/']) {
        const html = await (await fetch(origin + path)).text();
        expect(html).toContain('og-preview-v2.jpg');
      }
      // Removed or malformed layouts are 404s, never a different layout.
      for (const path of ['/layout/community%3Agone/', '/compare/x/y/']) {
        expect((await fetch(origin + path)).status).toBe(404);
      }
    } finally {
      await new Promise((r) => server.close(r));
    }
  });

  it('serves the app and generated catalog under a non-root site prefix', async () => {
    const root = mkdtempSync(join(tmpdir(), 'catalog-prefix-'));
    const real = async (svg: string) =>
      new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer());
    const siteUrl = `${SITE}/fork`;
    const catalog = await buildCatalog(base({ render: real, siteUrl, promoted: [] }));
    writeFiles(root, catalog.files);
    writeFiles(
      root,
      new Map([
        [
          'preview/default.png',
          await real('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'),
        ],
      ]),
    );
    const server = pagesServer(root, '/fork');
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('no port');
      const origin = `http://127.0.0.1:${address.port}`;
      expect(await verifyServed(origin, siteUrl, catalog.manifest)).toBe(
        manifestPaths(catalog.manifest).length,
      );
      expect((await fetch(`${origin}/fork/preview/manifest.json`)).status).toBe(200);
      expect((await fetch(`${origin}/preview/manifest.json`)).status).toBe(404);
      const page = await (
        await fetch(`${origin}/fork${manifestPaths(catalog.manifest)[0]}`)
      ).text();
      expect(page).toContain(`href="${siteUrl}${manifestPaths(catalog.manifest)[0]}"`);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      rmSync(root, { recursive: true, force: true });
    }
  });
});
