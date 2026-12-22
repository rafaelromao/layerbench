import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Cloudflare sends an address with a colon to the same one with `%3A`, which the app refuses: a
// public address has one spelling (`parsePublicPath`). GitHub Pages serves it as it is, and so does
// the script in front of staging's files.
const root = fileURLToPath(new URL('../../../..', import.meta.url));
const SITE = 'https://layerbench-staging.rafaelromao.workers.dev';
const folder = mkdtempSync(join(tmpdir(), 'layerbench-staging-site-'));
let runtime: Miniflare;

beforeAll(() => {
  const page = (path: string, text: string) => {
    mkdirSync(join(folder, path), { recursive: true });
    writeFileSync(join(folder, path, 'index.html'), text);
  };
  page('layout/qwerty', 'qwerty');
  page('layout/community:ada', 'ada');
  page('compare/qwerty/community:ada', 'qwerty and ada');
  writeFileSync(join(folder, '404.html'), 'not here');
  writeFileSync(join(folder, '_headers'), '/*\n  X-Robots-Tag: noindex\n');
  runtime = new Miniflare({
    modules: true,
    script: readFileSync(join(root, 'worker/staging-site.mjs'), 'utf8'),
    compatibilityDate: '2026-06-01',
    assets: {
      directory: folder,
      binding: 'ASSETS',
      routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
      assetConfig: {
        html_handling: 'auto-trailing-slash',
        not_found_handling: '404-page',
      },
    },
  });
});

afterAll(async () => {
  await runtime?.dispose();
  rmSync(folder, { recursive: true, force: true });
});

const open = (path: string) => runtime.dispatchFetch(`${SITE}${path}`, { redirect: 'manual' });

describe("the script in front of staging's files", () => {
  it.each([
    ['/layout/qwerty/', 'qwerty'],
    ['/layout/community:ada/', 'ada'],
    ['/layout/community:ada/?from=a-chat', 'ada'],
    ['/compare/qwerty/community:ada/', 'qwerty and ada'],
  ])('serves %s at its own address', async (path, text) => {
    const answer = await open(path);

    expect(answer.status).toBe(200);
    expect(await answer.text()).toBe(text);
  });

  it('sends an address without its slash to the one with it, colon and all', async () => {
    const answer = await open('/layout/community:ada');

    expect(answer.status).toBe(307);
    expect(answer.headers.get('location')).toBe('/layout/community:ada/');
    expect(answer.headers.get('x-robots-tag')).toBe('noindex');
  });

  it('answers what is not there with the 404 page', async () => {
    const answer = await open('/layout/community:nobody/');

    expect(answer.status).toBe(404);
    expect(await answer.text()).toBe('not here');
  });
});
