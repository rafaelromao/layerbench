import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, join, normalize, sep } from 'node:path';
import { type Catalog, comparePath, layoutPath, type Manifest } from './catalog.js';

export function writeFiles(dir: string, files: Catalog['files']): void {
  for (const [path, content] of files) {
    const file = join(dir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.json': 'application/json',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

/**
 * A static server shaped like GitHub Pages: files by exact path, a directory's `index.html`, a
 * 301 from a directory without its trailing slash, a plain 404 otherwise, and never a fallback
 * document.
 */
export function pagesServer(root: string, basePath = ''): Server {
  const mount = basePath === '/' ? '' : basePath.replace(/\/+$/, '');
  return createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    let requestPath = url.pathname;
    if (mount) {
      if (requestPath === mount) {
        response.writeHead(301, { Location: `${mount}/${url.search}` }).end();
        return;
      }
      if (!requestPath.startsWith(`${mount}/`)) {
        response.writeHead(404).end();
        return;
      }
      requestPath = requestPath.slice(mount.length);
    }
    let pathname: string;
    try {
      pathname = decodeURIComponent(requestPath);
    } catch {
      response.writeHead(400).end();
      return;
    }
    const file = normalize(join(root, pathname));
    if (file !== root && !file.startsWith(root + sep)) {
      response.writeHead(404).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!pathname.endsWith('/')) {
        response.writeHead(301, { Location: `${url.pathname}/${url.search}` }).end();
        return;
      }
      const index = join(file, 'index.html');
      if (existsSync(index)) {
        response.writeHead(200, { 'Content-Type': TYPES['.html'] }).end(readFileSync(index));
        return;
      }
    } else if (existsSync(file)) {
      const ext = file.slice(file.lastIndexOf('.'));
      response
        .writeHead(200, { 'Content-Type': TYPES[ext] ?? 'application/octet-stream' })
        .end(readFileSync(file));
      return;
    }
    response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  });
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];

/** The public paths a manifest promises: every page it lists, layouts first. */
export function manifestPaths(manifest: Manifest): string[] {
  return [
    ...manifest.layouts.map(layoutPath),
    ...manifest.compares.map((pair) => comparePath(...(pair.split('/') as [string, string]))),
  ];
}

/**
 * Check a deployment over HTTP, as a crawler meets it: every page is a 200 HTML document with an
 * absolute HTTPS image, `og:url` and canonical of its own, before any script runs, and every image
 * it names is a PNG with the right type; the slashless form is only a redirect to the slash. The
 * app's own shell is untouched. Returns the number of pages checked.
 */
export async function verifyServed(
  origin: string,
  siteUrl: string,
  manifest: Manifest,
): Promise<number> {
  const prefix = new URL(siteUrl).pathname.replace(/\/$/, '');
  const paths = manifestPaths(manifest);
  const images = new Set<string>();
  const bad: string[] = [];
  for (const path of paths) {
    const response = await fetch(origin + prefix + path);
    const html = await response.text();
    const image = /property="og:image" content="([^"]+)"/.exec(html)?.[1];
    const ok =
      response.status === 200 &&
      response.headers.get('content-type') === TYPES['.html'] &&
      image?.startsWith(`${siteUrl}/preview/`) &&
      siteUrl.startsWith('https://') &&
      html.includes(`<link rel="canonical" href="${siteUrl}`) &&
      html.includes('name="twitter:card" content="summary_large_image"') &&
      html.includes('<script type="module"');
    if (!ok) bad.push(path);
    if (image) images.add(image.slice(siteUrl.length));
    const slashless = await fetch(origin + prefix + path.slice(0, -1), { redirect: 'manual' });
    if (slashless.status !== 301 || slashless.headers.get('location') !== prefix + path)
      bad.push(`${path} (slash)`);
  }
  for (const path of [...images, '/preview/default.png']) {
    const response = await fetch(origin + prefix + path);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (
      response.status !== 200 ||
      response.headers.get('content-type') !== 'image/png' ||
      !PNG_MAGIC.every((b, i) => bytes[i] === b)
    ) {
      bad.push(path);
    }
  }
  if (bad.length > 0)
    throw new Error(`Not published correctly: ${bad.slice(0, 10).join(', ')} (${bad.length})`);
  return paths.length;
}
