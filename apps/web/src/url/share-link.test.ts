import { deflateSync } from 'node:zlib';
import { bundledLayout, toCanonicalJson } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import { encodeInline } from './inline.js';
import { encodeShareTarget, type ShareTarget } from '../contract/share-contract.js';
import {
  openedSearch,
  openShareAddress,
  openStoredShare,
  shareLink,
  shareTargetFromHref,
  verifyShareTarget,
} from './share-link.js';

const ORIGIN = 'https://layerbench.github.io';
const BASE = '/layerbench/';

async function inline(
  id = 'qwerty',
  patch: (layout: Record<string, unknown>) => unknown = (l) => l,
) {
  const layout = patch(toCanonicalJson(bundledLayout(id)!) as Record<string, unknown>);
  return `inline:${await encodeInline(layout as never)}`;
}

describe('the long link of a share', () => {
  it('is the target on this site, under its base path', () => {
    const path = encodeShareTarget({ route: 'analyze', a: { ref: 'romak', layer: 2 } });
    expect(shareLink(path, ORIGIN, BASE)).toBe(
      `${ORIGIN}/layerbench/analyze?layer=2&layout=romak&share=1`,
    );
    expect(shareLink(path, ORIGIN, '/')).toBe(`${ORIGIN}/analyze?layer=2&layout=romak&share=1`);
  });

  it('reads back as the same target, with or without the static host directory slash', () => {
    const target: ShareTarget = {
      route: 'compare',
      a: { ref: 'romak', layer: 1 },
      b: { ref: 'community:mine', layer: 0 },
    };
    const link = shareLink(encodeShareTarget(target), ORIGIN, BASE);
    expect(shareTargetFromHref(link, ORIGIN, BASE)).toEqual({ ok: true, target });
    const slashed = link.replace('/compare?', '/compare/?');
    expect(shareTargetFromHref(slashed, ORIGIN, BASE)).toEqual({ ok: true, target });
    const relative = slashed.slice(ORIGIN.length);
    expect(shareTargetFromHref(relative, ORIGIN, BASE)).toEqual({ ok: true, target });
  });

  it('stays on this site: another origin, credentials, or a path outside the base are refused', () => {
    const path = encodeShareTarget({ route: 'analyze', a: { ref: 'romak', layer: 0 } });
    for (const href of [
      `https://evil.example/layerbench${path}`,
      `${ORIGIN.replace('https://', 'https://user:pass@')}/layerbench${path}`,
      `${ORIGIN}${path}`,
      `${ORIGIN}/other${path}`,
      `${ORIGIN}/layerbench/library?layout=romak&share=1`,
      `${ORIGIN}/layerbench/analyze/extra?layout=romak&share=1`,
      `http://layerbench.github.io/layerbench${path}`,
    ]) {
      expect(shareTargetFromHref(href, ORIGIN, BASE).ok, href).toBe(false);
    }
  });

  it('passes the contract its own errors', () => {
    const result = shareTargetFromHref(
      `${ORIGIN}/layerbench/analyze?unexpected=x&layout=romak&share=1`,
      ORIGIN,
      BASE,
    );
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/unsupported fields/) });
  });
});

describe('the view a share opens', () => {
  it('names the layouts and the layers, and nothing of the analysis', () => {
    expect(openedSearch({ route: 'analyze', a: { ref: 'romak', layer: 0 } })).toEqual({
      layout: 'romak',
    });
    expect(openedSearch({ route: 'analyze', a: { ref: 'romak', layer: 3 } })).toEqual({
      layout: 'romak',
      layer: '3',
    });
    expect(
      openedSearch({
        route: 'compare',
        a: { ref: 'romak', layer: 0 },
        b: { ref: 'qwerty', layer: 4 },
      }),
    ).toEqual({ layout: 'romak', b: 'qwerty', layerB: '4' });
  });
});

describe('verifying the contents of a share, before a link is made and after one is opened', () => {
  it('accepts public and inline layouts, mixed in a comparison', async () => {
    const path = encodeShareTarget({
      route: 'compare',
      a: { ref: 'romak', layer: 1 },
      b: { ref: await inline(), layer: 0 },
    });
    expect(await verifyShareTarget(path)).toMatchObject({ ok: true });
    const community = encodeShareTarget({
      route: 'analyze',
      a: { ref: 'community:somebody-else', layer: 0 },
    });
    expect(await verifyShareTarget(community)).toMatchObject({ ok: true });
  });

  it('refuses a bundled layout this build does not have', async () => {
    const path = encodeShareTarget({ route: 'analyze', a: { ref: 'no-such-layout', layer: 0 } });
    expect(await verifyShareTarget(path)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/no-such-layout/),
    });
  });

  it('refuses a snapshot that is not a layout, is not canonical, or is too large', async () => {
    const junk = `inline:${Buffer.from('not deflate').toString('base64url')}`;
    const notALayout = `inline:${encodeJson({ hello: 'world' })}`;
    const extra = `inline:${encodeJson({
      ...(toCanonicalJson(bundledLayout('qwerty')!) as object),
      corpusText: 'private',
    })}`;
    const bomb = `inline:${encodeJson('a'.repeat(4_000_000))}`;
    for (const ref of [junk, notALayout, extra, bomb]) {
      const path = encodeShareTarget({ route: 'analyze', a: { ref, layer: 0 } });
      expect(await verifyShareTarget(path), ref.slice(0, 20)).toMatchObject({ ok: false });
    }
  });

  it('refuses a layer the layout does not have, as the editor would show it', async () => {
    const qwerty = bundledLayout('qwerty')!;
    const count = qwerty.layers.length;
    const bundled = encodeShareTarget({ route: 'analyze', a: { ref: 'qwerty', layer: count } });
    expect(await verifyShareTarget(bundled)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/layer/),
    });
    const edited = encodeShareTarget({
      route: 'compare',
      a: { ref: 'romak', layer: 0 },
      b: { ref: await inline(), layer: count },
    });
    expect(await verifyShareTarget(edited)).toMatchObject({ ok: false });
    if (count > 1) {
      const last = encodeShareTarget({
        route: 'analyze',
        a: { ref: await inline(), layer: count - 1 },
      });
      expect(await verifyShareTarget(last)).toMatchObject({ ok: true });
    }
  });

  it('refuses what the contract refuses, without looking at the layouts', async () => {
    expect(
      await verifyShareTarget('/analyze?corpus=en-general&layout=qwerty&share=1'),
    ).toMatchObject({
      ok: false,
    });
  });
});

function encodeJson(value: unknown): string {
  return deflateSync(JSON.stringify(value)).toString('base64url');
}

it('opens the inline layout in a copied legacy Analyze address without the sender’s corpus', async () => {
  const ref = await inline();
  const href = `/analyze?corpus=en-general&share=1#layout=${encodeURIComponent(ref)}`;
  expect(await openShareAddress(href, ORIGIN, '/')).toEqual({
    ok: true,
    target: { route: 'analyze', a: { ref, layer: 0 } },
  });
});

it('keeps Compare order and layers while dropping old analysis and rule data', async () => {
  const ref = await inline('magic-romak');
  const href = `/compare/?case=model&corpus=x&corpus2=y&heat=effort&layerA=1&layerB=1&layout=magic-romak&mix=25&off=x&rules=custom%3Ax&sample=10000&share=1&space=1&text=x#b=${encodeURIComponent(ref)}&rulesSnapshot=v1.unreadable`;
  expect(await openShareAddress(href, ORIGIN, '/')).toEqual({
    ok: true,
    target: { route: 'compare', a: { ref: 'magic-romak', layer: 1 }, b: { ref, layer: 1 } },
  });
});

it('still validates the original size, duplicate settings and remaining layout data', async () => {
  for (const tail of [
    'corpus=y&layout=qwerty&share=1',
    'layout=qwerty&share=1#rulesSnapshot=x&rulesSnapshot=y',
    'layout=qwerty&share=1#rulesSnapshot=x&',
    'layout=qwerty&share=2',
    'layout=qwerty&share=1&unknown=x',
    'layout=qwerty&share=1#layout=inline%3Aabc',
    'layer=31&layout=qwerty&share=1',
    'share=1#layout=inline%3Aabc',
    `layout=qwerty&share=1#rulesSnapshot=${'x'.repeat(2_000_000)}`,
  ]) {
    expect((await openShareAddress(`/analyze?corpus=x&${tail}`, ORIGIN, '/')).ok).toBe(false);
  }
});

it('bounds the stored record before discarding a legacy rule snapshot', async () => {
  const target = '/analyze?layout=qwerty&share=1#rulesSnapshot=v1.';
  expect((await openStoredShare(target.padEnd(48 * 1024, 'x'))).ok).toBe(true);
  expect((await openStoredShare(target.padEnd(48 * 1024 + 1, 'x'))).ok).toBe(false);
});

it.each([
  '/analyze/?corpus=en-general&layout=qwerty&share=1',
  '/compare/?b=romak&corpus=en-general&layout=qwerty&share=1',
])('opens the legacy directory form of a stored target, %s', async (path) => {
  const expected = await openStoredShare(path.replace('/?', '?'));
  expect(expected.ok).toBe(true);
  expect(await openStoredShare(path)).toEqual(expected);
  expect((await verifyShareTarget(path)).ok).toBe(false);
});

it.each([
  ['qwerty', 'magic-romak', 0, 1],
  ['magic-romak', 'qwerty', 1, 0],
] as const)('recovers explicit legacy first layers for %s and %s', async (a, b, layerA, layerB) => {
  const path = `/compare?b=${b}&corpus=en-general&layerA=${layerA}&layerB=${layerB}&layout=${a}&share=1`;
  const expected = {
    ok: true,
    target: { route: 'compare', a: { ref: a, layer: layerA }, b: { ref: b, layer: layerB } },
  };
  expect(await openStoredShare(path)).toEqual(expected);
  expect(await openShareAddress(path, ORIGIN, '/')).toEqual(expected);
  expect((await verifyShareTarget(path)).ok).toBe(false);
  const side = layerA === 0 ? 'layerA' : 'layerB';
  for (const value of ['00', `0&${side}=1`, `1&${side}=0`]) {
    expect((await openStoredShare(path.replace(`${side}=0`, `${side}=${value}`))).ok).toBe(false);
  }
});
