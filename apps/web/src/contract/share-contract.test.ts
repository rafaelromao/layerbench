import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { documentedLayouts } from '@layerbench/core';
import { describe, expect, it } from 'vitest';
import {
  encodeShareTarget,
  inlineBlob,
  inlineRef,
  isInlineRef,
  isPublicRef,
  MAX_SHARE_TARGET_CHARS,
  parseShareTarget,
  type ShareTarget,
} from './share-contract.js';

const BLOB = 'eJxLy89NLUkFAAdyAkM';
const INLINE = `inline:${BLOB}`;

function ok(target: string): ShareTarget {
  const parsed = parseShareTarget(target);
  if (!parsed.ok) throw new Error(`expected a valid target, got: ${parsed.error}`);
  return parsed.target;
}

function rejected(target: string): string {
  const parsed = parseShareTarget(target);
  if (parsed.ok) throw new Error(`expected ${target} to be rejected`);
  return parsed.error;
}

describe('the reference to a layout carried whole', () => {
  it('is the blob after `inline:`, as every link already made has it', () => {
    expect(inlineRef(BLOB)).toBe(INLINE);
    expect(isInlineRef(INLINE)).toBe(true);
    expect(inlineBlob(INLINE)).toBe(BLOB);
    // A link cut short still says what it is, and unpacks to nothing.
    expect(inlineBlob('inline:')).toBe('');
  });

  it('is told from every other reference, which carries no blob', () => {
    for (const ref of ['romak', 'community:romak', 'custom:mine', 'local-draft:1', 'inline', '']) {
      expect(isInlineRef(ref), ref).toBe(false);
      expect(inlineBlob(ref), ref).toBeNull();
    }
  });
});

describe('share target encoding', () => {
  it('writes an Analyze public layout as a bare route with the contract marker', () => {
    const target: ShareTarget = { route: 'analyze', a: { ref: 'romak', layer: 0 } };
    expect(encodeShareTarget(target)).toBe('/analyze?layout=romak&share=1');
    expect(ok('/analyze?layout=romak&share=1')).toEqual(target);
  });

  it('keeps an inline layout and its layer out of the query string', () => {
    const target: ShareTarget = { route: 'analyze', a: { ref: INLINE, layer: 3 } };
    const encoded = encodeShareTarget(target);
    expect(encoded).toBe(`/analyze?layer=3&share=1#layout=${encodeURIComponent(INLINE)}`);
    expect(ok(encoded)).toEqual(target);
  });

  it('keeps the order and the independent layers of a Compare pair', () => {
    const target: ShareTarget = {
      route: 'compare',
      a: { ref: 'community:my-board', layer: 2 },
      b: { ref: 'qwerty', layer: 0 },
    };
    const encoded = encodeShareTarget(target);
    expect(encoded).toBe('/compare?b=qwerty&layerA=2&layout=community%3Amy-board&share=1');
    expect(ok(encoded)).toEqual(target);
    const swapped = encodeShareTarget({ ...target, a: target.b, b: target.a });
    expect(ok(swapped)).toEqual({ route: 'compare', a: target.b, b: target.a });
  });

  it('shares a Compare pair of a public layout and an edited copy, each on its own layer', () => {
    const target: ShareTarget = {
      route: 'compare',
      a: { ref: 'qwerty', layer: 1 },
      b: { ref: INLINE, layer: 4 },
    };
    const encoded = encodeShareTarget(target);
    expect(encoded).toBe(
      `/compare?layerA=1&layerB=4&layout=qwerty&share=1#b=${encodeURIComponent(INLINE)}`,
    );
    expect(ok(encoded)).toEqual(target);
  });

  it('writes the same bytes however the target was assembled', () => {
    const a = encodeShareTarget({
      route: 'compare',
      a: { ref: INLINE, layer: 0 },
      b: { ref: INLINE, layer: 0 },
    });
    expect(a).toBe(
      `/compare?share=1#b=${encodeURIComponent(INLINE)}&layout=${encodeURIComponent(INLINE)}`,
    );
  });

  it('refuses to encode a ref that is not a public layout or an inline snapshot', () => {
    for (const ref of ['custom:mine', '', 'community:', 'a b', 'inline:', 'inline:+/=', '../x']) {
      expect(() => encodeShareTarget({ route: 'analyze', a: { ref, layer: 0 } })).toThrow();
    }
    expect(() => encodeShareTarget({ route: 'analyze', a: { ref: 'romak', layer: 32 } })).toThrow();
    expect(() =>
      encodeShareTarget({ route: 'analyze', a: { ref: 'romak', layer: 1.5 } }),
    ).toThrow();
  });
});

describe('share target validation', () => {
  it('rejects every analysis setting, whatever its value', () => {
    for (const setting of [
      'corpus=en-general',
      'corpus2=pt-br-general',
      'mix=40',
      'rules=layouts_doc',
      'rules=custom%3Amine',
      'case=model',
      'text=num',
      'space=1',
      'heat=sfb',
      'sample=10000',
      'off=combos',
      'l=qwerty',
    ]) {
      expect(rejected(`/analyze?layout=romak&${setting}&share=1`)).toMatch(/unsupported|unknown/i);
    }
    expect(rejected(`/analyze?layout=romak&share=1#unexpected=value`)).toMatch(
      /unsupported|unknown/i,
    );
  });

  it('rejects repeated fields in the query and in the fragment', () => {
    expect(rejected('/analyze?layout=romak&layout=qwerty&share=1')).toMatch(/repeat/i);
    expect(rejected('/analyze?layout=romak&share=1&share=1')).toMatch(/repeat/i);
    expect(rejected(`/analyze?share=1#layout=${INLINE}&layout=${INLINE}`)).toMatch(/repeat/i);
    expect(rejected(`/analyze?layout=romak&share=1#layout=${INLINE}`)).toMatch(/repeat|twice/i);
  });

  it('requires the layouts its route needs and no other', () => {
    expect(rejected('/analyze?share=1')).toMatch(/missing/i);
    expect(rejected('/compare?layout=romak&share=1')).toMatch(/missing/i);
    expect(rejected('/compare?b=romak&share=1')).toMatch(/missing/i);
    expect(rejected('/analyze?b=qwerty&layout=romak&share=1')).toMatch(/unsupported|unknown/i);
    expect(rejected('/analyze?layerA=1&layout=romak&share=1')).toMatch(/unsupported|unknown/i);
    expect(rejected('/compare?layer=1&b=qwerty&layout=romak&share=1')).toMatch(
      /unsupported|unknown/i,
    );
  });

  it('accepts only a layer index the editor can show, written only when it is not the first', () => {
    for (const layer of ['0', '00', '01', '32', '-1', '1.5', '1e1', '', 'x', '9007199254740993']) {
      expect(rejected(`/analyze?layer=${layer}&layout=romak&share=1`)).toMatch(/layer/i);
    }
    expect(rejected('/compare?b=qwerty&layerA=2&layerB=40&layout=romak&share=1')).toMatch(/layer/i);
    expect(ok('/analyze?layer=31&layout=romak&share=1')).toEqual({
      route: 'analyze',
      a: { ref: 'romak', layer: 31 },
    });
  });

  it('accepts only public layout references or inline snapshots', () => {
    for (const ref of [
      'custom%3Amine',
      'custom%3A',
      'community%3A',
      'community%3Aa%2Fb',
      'a%20b',
      'index',
      '..%2Fqwerty',
      `${'a'.repeat(65)}`,
      'inline%3Aabc',
    ]) {
      expect(rejected(`/analyze?layout=${ref}&share=1`)).toMatch(/layout|reference/i);
    }
    expect(ok(`/analyze?layout=${'a'.repeat(64)}&share=1`).a.ref).toBe('a'.repeat(64));
    expect(ok('/analyze?layout=community%3Ashared-1&share=1').a.ref).toBe('community:shared-1');
  });

  it('keeps inline snapshots in the fragment, as base64url only', () => {
    expect(rejected(`/analyze?layout=${encodeURIComponent(INLINE)}&share=1`)).toMatch(/fragment/i);
    expect(rejected('/analyze?share=1#layout=romak')).toMatch(/inline|snapshot/i);
    expect(rejected(`/analyze?share=1#layout=${encodeURIComponent('inline:a+b')}`)).toMatch(
      /snapshot|inline/i,
    );
    expect(rejected(`/analyze?share=1#layout=${encodeURIComponent('inline:')}`)).toMatch(
      /snapshot|inline/i,
    );
    expect(rejected('/analyze?share=1#other=1')).toMatch(/unsupported|unknown/i);
  });

  it('requires the contract marker and the one canonical spelling of everything else', () => {
    for (const ref of ['inline:abc', 'inline%3aabc', 'inline%3A%61bc', 'inline%3Aabc&']) {
      expect(rejected(`/analyze?share=1#layout=${ref}`)).toMatch(/canonical|malformed/i);
    }
    expect(rejected('/compare?share=1#layout=inline%3Aa&b=inline%3Ab')).toMatch(/canonical/i);
    expect(rejected('/analyze?layout=romak')).toMatch(/share link|marker|version/i);
    expect(rejected('/analyze?layout=romak&share=2')).toMatch(/share link|marker|version/i);
    expect(rejected('/analyze?share=1&layout=romak')).toMatch(/canonical/i);
    expect(rejected('/compare?layout=romak&b=qwerty&share=1')).toMatch(/canonical/i);
    expect(rejected('/analyze?layout=romak&share=1#')).toMatch(/canonical/i);
    expect(rejected('/analyze/?layout=romak&share=1')).toMatch(/route|only/i);
    expect(rejected('/library?layout=romak&share=1')).toMatch(/route|only/i);
    expect(rejected('analyze?layout=romak&share=1')).toMatch(/route|only|invalid/i);
    expect(rejected('//evil.example/analyze?layout=romak&share=1')).toMatch(/route|only|invalid/i);
    expect(rejected('https://evil.example/analyze?layout=romak&share=1')).toMatch(
      /route|only|invalid/i,
    );
  });

  it('is bounded and printable ASCII', () => {
    const big = `inline:${'A'.repeat(MAX_SHARE_TARGET_CHARS)}`;
    expect(rejected(`/analyze?share=1#layout=${big}`)).toMatch(/large|long|size/i);
    expect(rejected('/analyze?layout=romak&share=1\n')).toMatch(/invalid|character/i);
    expect(rejected('/analyze?layout=romák&share=1')).toMatch(/invalid|character/i);
  });
});

describe('the contract shared with the sign-in Worker', () => {
  it('imports nothing, so the Worker bundles no layout registry, codec or router', () => {
    const source = readFileSync(join(process.cwd(), 'src/contract/share-contract.ts'), 'utf8');
    expect(source).not.toMatch(/^\s*import\s/m);
    expect(source).not.toMatch(/import\.meta/);
    expect(source).not.toMatch(/localeCompare/);
  });

  it('names every bundled layout by a public reference', () => {
    for (const layout of documentedLayouts()) expect(isPublicRef(layout.id ?? '')).toBe(true);
    expect(isPublicRef('community:a1_B-2')).toBe(true);
  });

  it('refuses addresses that leave the route: other hosts, backslashes, dot segments', () => {
    for (const target of [
      '//evil.example/analyze?layout=romak&share=1',
      '/\\evil.example/analyze?layout=romak&share=1',
      '/analyze?layout=..%2F..%2Fqwerty&share=1',
      '/../analyze?layout=romak&share=1',
      '/analyze%3Flayout=romak&share=1',
      '\\analyze?layout=romak&share=1',
    ])
      expect(parseShareTarget(target).ok).toBe(false);
  });
});
