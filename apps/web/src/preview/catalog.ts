import { createHash } from 'node:crypto';
import { type Layout, type PublishedCatalog, toCanonicalJson } from '@layerbench/core';
import type { CommunityRead } from '../community/community.js';
import { isCommunityRef } from '../community/ref.js';
import { COMMUNITY_PREFIX } from '../contract/share-contract.js';
import {
  byline,
  COMPARE_ART_A,
  COMPARE_ART_B,
  compareCard,
  illustration,
  LAYOUT_ART,
  layoutCard,
  TEMPLATE_VERSION,
} from './card.js';
import { type PageMeta, renderPage } from './page.js';
import { type PublicEntry, publicAliases, publicEntries, segment } from './resolve.js';

/** Bumped when the way images are rendered (the library, its settings) changes. */
export const RENDERER_VERSION = 'sharp-1';

export const GENERIC_IMAGE = '/preview/default.png';

export type Bytes = Uint8Array;

export interface Manifest extends PublishedCatalog {
  version: 1;
  /** The commits the application and the community data were built from. */
  app: string;
  community: string;
  /** The renderer, template and font the images were made with. */
  renderer: string;
  /** Segments with a page, the primary ones in catalog order, then the aliases'. */
  layouts: string[];
  /** `<a>/<b>` of every ordered page: both orders of a pair, self-comparisons, then aliases'. */
  compares: string[];
  /** Compatibility aliases, `old ID → current ID`. */
  aliases: Record<string, string>;
  /** Image path → the fingerprint of what it was made from. */
  images: Record<string, string>;
  pages: number;
}

export interface CatalogInput {
  bundled: Layout[];
  community: CommunityRead[];
  /** The built application's entry document. */
  shell: string;
  /** `https://layerbench.github.io`, with no trailing slash. */
  siteUrl: string;
  /** SVG in, PNG out. */
  render: (svg: string) => Promise<Bytes>;
  /** A fingerprint of the fonts the renderer draws with. */
  fonts: string;
  revisions: { app: string; community: string };
  /** IDs of community layouts now bundled, whose old public pages stay valid. */
  moved?: string[];
  aliases?: Record<string, string>;
  /** The last published catalog: an image whose fingerprint is unchanged is not drawn again. */
  previous?: { manifest: Manifest; read: (path: string) => Bytes | undefined };
}

export interface Catalog {
  files: Map<string, Bytes | string>;
  manifest: Manifest;
  rendered: number;
  reused: number;
}

const sha = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

export const layoutPath = (id: string) => `/layout/${segment(id)}/`;
export const comparePath = (a: string, b: string) => `/compare/${segment(a)}/${segment(b)}/`;

/** A file name for an ID: its segment with `:` made `~3A`; `~` is in no segment. */
export const fileKey = (id: string) => segment(id).replaceAll(':', '~3A');

/**
 * The name of the image both orders of a pair share: the sorted segments, `-` made `~2D` so the
 * `--` between them occurs in neither, `:` made `~3A`.
 */
export function comparisonImageKey(a: string, b: string): string {
  return [a, b]
    .sort()
    .map((id) => fileKey(id).replaceAll('-', '~2D'))
    .join('--');
}

/** The directory a public path is served from: the URL's segment, decoded as a server does. */
const dirOf = (path: string) => decodeURIComponent(path.replace(/^\/|\/$/g, ''));

export const layoutImagePath = (id: string) => `/preview/layout/${fileKey(id)}.png`;
export const compareImagePath = (a: string, b: string) =>
  `/preview/compare/${comparisonImageKey(a, b)}.png`;

/** What a layout's images depend on: its content, the template, the renderer and the fonts. */
export function layoutFingerprint(layout: Layout, input: { fonts: string }): string {
  return sha(
    [TEMPLATE_VERSION, RENDERER_VERSION, input.fonts, JSON.stringify(toCanonicalJson(layout))].join(
      '\n',
    ),
  );
}

export async function buildCatalog(input: CatalogInput): Promise<Catalog> {
  const entries = publicEntries(input.bundled, input.community);
  // What the last publication listed under `community:` and no longer does, and the aliases it kept,
  // are carried forward: a link to one bundled in between keeps its page, and one to a layout since
  // removed finds nothing, as `publicAliases` drops an alias whose target is gone.
  const before = input.previous?.manifest;
  const wasCommunity = (before?.layouts ?? [])
    .filter(isCommunityRef)
    .map((id) => id.slice(COMMUNITY_PREFIX.length));
  const aliases = publicAliases(entries, [...(input.moved ?? []), ...wasCommunity], {
    ...before?.aliases,
    ...input.aliases,
  });
  const files: Catalog['files'] = new Map();
  const images: Manifest['images'] = {};
  let rendered = 0;
  let reused = 0;

  const image = async (path: string, fingerprint: string, svg: () => string) => {
    images[path] = fingerprint;
    const before = input.previous;
    const old = before?.manifest.images[path] === fingerprint ? before.read(path) : undefined;
    if (old) {
      reused++;
      files.set(path.slice(1), old);
      return;
    }
    rendered++;
    files.set(path.slice(1), await input.render(svg()));
  };

  const prints = new Map(entries.map((e) => [e.id, layoutFingerprint(e.layout, input)]));
  const fingerprint = (id: string) => prints.get(id) as string;
  const art = new Map(
    entries.map((e) => [
      e.id,
      {
        full: illustration(e.layout, LAYOUT_ART),
        a: illustration(e.layout, COMPARE_ART_A),
        b: illustration(e.layout, COMPARE_ART_B),
      },
    ]),
  );
  const entry = new Map(entries.map((e) => [e.id, e]));
  const get = (id: string) => entry.get(id) as PublicEntry;

  for (const e of entries) {
    await image(layoutImagePath(e.id), fingerprint(e.id), () =>
      layoutCard(e.layout, (art.get(e.id) as { full: string }).full),
    );
  }
  // One image for the unordered pair: the first of the sorted IDs on the left, whichever order the
  // page was asked in.
  const sorted = entries.map((e) => e.id).sort();
  for (const [i, idA] of sorted.entries()) {
    for (const idB of sorted.slice(i)) {
      const a = get(idA);
      const b = get(idB);
      await image(compareImagePath(idA, idB), sha(fingerprint(idA) + fingerprint(idB)), () =>
        compareCard(
          a.layout,
          (art.get(idA) as { a: string }).a,
          b.layout,
          (art.get(idB) as { b: string }).b,
        ),
      );
    }
  }

  const pageCount = { n: 0 };
  const page = (path: string, meta: Omit<PageMeta, 'url'>) => {
    files.set(
      `${dirOf(path)}/index.html`,
      renderPage(input.shell, { ...meta, url: input.siteUrl + path }),
    );
    pageCount.n++;
  };
  const absolute = (path: string) => input.siteUrl + path;
  const layoutMeta = (e: PublicEntry) => ({
    title: `${e.layout.name} — LayerBench`,
    description: `${e.layout.name}${e.layout.author ? ` ${byline(e.layout)}` : ''}: a keyboard layout in LayerBench. Open it to see its layers and analyze it.`,
    image: absolute(layoutImagePath(e.id)),
    imageAlt: `${e.layout.name} base layer on a keyboard, with the LayerBench logo.`,
  });
  const compareMeta = (idA: string, idB: string) => {
    const a = get(idA).layout;
    const b = get(idB).layout;
    return {
      title: `${a.name} vs ${b.name} — LayerBench`,
      description: `Compare the keyboard layouts ${a.name} and ${b.name} in LayerBench.`,
      image: absolute(compareImagePath(idA, idB)),
      imageAlt: `${a.name} and ${b.name} base layers side by side, with the LayerBench logo.`,
    };
  };

  const ids = entries.map((e) => e.id);
  const layouts = [...ids];
  const compares: string[] = [];
  for (const e of entries) page(layoutPath(e.id), layoutMeta(e));
  for (const a of ids) {
    for (const b of ids) {
      page(comparePath(a, b), compareMeta(a, b));
      compares.push(`${a}/${b}`);
    }
  }
  const primary = pageCount.n;
  // An alias page carries its target's card and is its own address, so a link made while its layout
  // was a community one still opens, in the order it was shared.
  for (const [from, to] of Object.entries(aliases)) {
    page(layoutPath(from), layoutMeta(get(to)));
    layouts.push(from);
    for (const other of ids) {
      page(comparePath(from, other), compareMeta(to, other));
      page(comparePath(other, from), compareMeta(other, to));
      compares.push(`${from}/${other}`, `${other}/${from}`);
    }
    page(comparePath(from, from), compareMeta(to, to));
    compares.push(`${from}/${from}`);
  }

  const manifest: Manifest = {
    version: 1,
    app: input.revisions.app,
    community: input.revisions.community,
    renderer: sha([TEMPLATE_VERSION, RENDERER_VERSION, input.fonts].join()),
    layouts,
    compares,
    aliases,
    images,
    pages: primary,
  };
  files.set('preview/manifest.json', `${JSON.stringify(manifest, null, 1)}\n`);
  return { files, manifest, rendered, reused };
}

export interface Budget {
  /** Total bytes of the generated catalog, images and pages. */
  maxBytes: number;
  maxFiles: number;
  maxMillis: number;
}

/**
 * Conservative limits, well under GitHub Pages' 1 GB published-site limit, which the application's
 * own assets and corpora share: 300 MB for the catalog (a planning size of 80 KB an image is
 * 53 MB at 35 layouts), and an hour of runner time is far over what one build takes.
 */
export const BUDGET: Budget = { maxBytes: 300_000_000, maxFiles: 20_000, maxMillis: 30 * 60_000 };

export function measure(files: Catalog['files']): { bytes: number; files: number } {
  let bytes = 0;
  for (const f of files.values()) bytes += typeof f === 'string' ? Buffer.byteLength(f) : f.length;
  return { bytes, files: files.size };
}

/** Throws, so nothing is published, when the catalog is past its budget. */
export function enforceBudget(
  files: Catalog['files'],
  millis: number,
  budget: Budget = BUDGET,
): { bytes: number; files: number } {
  const size = measure(files);
  if (size.bytes > budget.maxBytes) {
    throw new Error(`The catalog is ${size.bytes} bytes, over its ${budget.maxBytes} byte budget`);
  }
  if (size.files > budget.maxFiles) {
    throw new Error(`The catalog is ${size.files} files, over its ${budget.maxFiles} file budget`);
  }
  if (millis > budget.maxMillis) {
    throw new Error(`The catalog took ${millis} ms, over its ${budget.maxMillis} ms budget`);
  }
  return size;
}
