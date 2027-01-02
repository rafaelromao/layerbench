import { describe, expect, it, vi } from 'vitest';
import { structureHash } from '../analysis/hash.js';
import breezeJson from '../fixtures/magic-breeze.json';
import { bundledLayout } from '../layouts/index.js';
import { compileLayout } from './compile.js';
import { toCanonicalJson } from './json.js';
import { duplicateLayer } from './ops.js';
import {
  isLayoutLink,
  LAYER_MORPH_MATCH,
  LayoutSchema,
  layoutJsonSchema,
  parseLayout,
  safeParseLayout,
} from './schema.js';
import type { AdaptiveTrigger, Binding, Layout } from './types.js';

function withBranches(triggers: AdaptiveTrigger[]): Layout {
  return {
    format: 'layerbench/layout@1',
    name: 'Branches',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'base',
        bindings: {
          LHM: { kind: 'adaptive', default: { kind: 'kp', symbol: 'h' }, triggers },
        },
      },
    ],
  };
}

const branchesOf = (l: Layout) => {
  const b = l.layers[0].bindings.LHM;
  return b.kind === 'adaptive' ? b.triggers : undefined;
};

/** Why a document is refused that holds more values than any layout needs. */
const TOO_MANY = 'The document holds more than 50,000 values, too many to be read';

describe("a layer's colour", () => {
  const coloured = (color?: 'red' | 'teal'): Layout => {
    const l = withBranches([]);
    return { ...l, layers: [{ ...l.layers[0], ...(color ? { color } : {}) }] };
  };

  it('is written after the name, read back, and absent when the layer chose none', () => {
    const json = toCanonicalJson(coloured('red'));
    expect(Object.keys((json.layers as Record<string, unknown>[])[0])).toEqual([
      'id',
      'color',
      'bindings',
    ]);
    const parsed = safeParseLayout(json);
    expect(parsed.ok && parsed.layout.layers[0].color).toBe('red');
    expect('color' in (toCanonicalJson(coloured()).layers as Record<string, unknown>[])[0]).toBe(
      false,
    );
  });

  it('must be one of the palette', () => {
    const json = toCanonicalJson(coloured('red'));
    (json.layers as Record<string, unknown>[])[0].color = '#ff0000';
    expect(safeParseLayout(json).ok).toBe(false);
  });

  it('is drawn, not typed: it leaves the analysis identity alone', () => {
    expect(structureHash(coloured('teal'))).toBe(structureHash(coloured()));
    expect(compileLayout(coloured('teal')).layers[0].color).toBe('teal');
  });

  it('is not carried to a duplicate, so the copy can be told apart', () => {
    const copy = duplicateLayer(coloured('red'), 0);
    expect(copy?.layout.layers[1].color).toBeUndefined();
    expect(copy?.layout.layers[0].color).toBe('red');
  });
});

describe('adaptive branches in the canonical document', () => {
  it('keeps a branch that names no key yet, so the document reads back', () => {
    const fresh = withBranches([{ afterAny: [], binding: { kind: 'kp', symbol: '' } }]);
    const json = toCanonicalJson(fresh);
    const parsed = safeParseLayout(JSON.parse(JSON.stringify(json)));
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    expect(branchesOf(parsed.layout)).toEqual([
      { afterAny: [], binding: { kind: 'kp', symbol: '' } },
    ]);
  });

  it('writes a branch on tags, or on keys, as it is', () => {
    const triggers: AdaptiveTrigger[] = [
      { afterTags: ['alpha2'], binding: { kind: 'kp', symbol: 'x' } },
      { afterAny: ['a'], binding: { kind: 'kp', symbol: 'h' } },
    ];
    const parsed = safeParseLayout(toCanonicalJson(withBranches(triggers)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(branchesOf(parsed.layout)).toEqual(triggers);
  });
});

describe('a hold of several modifiers in the document', () => {
  const held = (hold: Layout['layers'][number]['bindings'][string]): Layout => ({
    format: 'layerbench/layout@1',
    name: 'Held',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'base',
        bindings: { LBR: { kind: 'hold_tap', tap: { kind: 'kp', symbol: 'f' }, hold } },
      },
    ],
  });
  const holdOf = (l: Layout) => {
    const b = l.layers[0].bindings.LBR;
    return b.kind === 'hold_tap' ? b.hold : undefined;
  };

  it('keeps the modifiers held with the first, and reads them back', () => {
    const doc = toCanonicalJson(held({ kind: 'mod', mod: 'LGUI', also: ['LSHIFT'] }));
    const parsed = safeParseLayout(doc);
    expect(parsed.ok && holdOf(parsed.layout)).toEqual({
      kind: 'mod',
      mod: 'LGUI',
      also: ['LSHIFT'],
    });
  });

  it('writes a plain modifier as it was, with nothing held with it', () => {
    const doc = toCanonicalJson(held({ kind: 'mod', mod: 'LGUI' }));
    expect(JSON.stringify(doc)).toContain('"hold":{"kind":"mod","mod":"LGUI"}');
  });
});

describe('a layer morph in the document', () => {
  type Doc = ReturnType<typeof toCanonicalJson>;
  const morphOf = (doc: Doc) =>
    (doc.layers as { bindings: Record<string, Record<string, unknown>> }[])[0].bindings.LHI;
  /** A morph on the base layer, which says when it comes on as `match` when one is given. */
  const morphing = (match?: string) => {
    const doc = toCanonicalJson({
      format: 'layerbench/layout@1',
      name: 'Morph',
      geometry: { preset: '3x5+2' },
      keys: { space: 'L0' },
      layers: [
        {
          id: 'base',
          bindings: {
            LHI: {
              kind: 'layer_morph',
              layers: ['base'],
              active: { kind: 'kp', symbol: 'b' },
              inactive: { kind: 'kp', symbol: 'a' },
            },
          },
        },
      ],
    });
    if (match !== undefined) morphOf(doc).match = match;
    return doc;
  };

  it('is written with no match: it changes while any of its layers is on', () => {
    expect(morphOf(morphing())).not.toHaveProperty('match');
  });

  it('reads `any` on a morph, and writes the morph without it', () => {
    const parsed = safeParseLayout(morphing('any'));
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (parsed.ok) {
      expect(toCanonicalJson(parsed.layout)).toEqual(morphing());
    }
  });

  it('is refused when it comes on only with all of its layers, which zmk-layer-morph cannot do', () => {
    const parsed = safeParseLayout(morphing('all'));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error).toContain(LAYER_MORPH_MATCH);
      expect(parsed.error).toContain('→ at layers[0].bindings.LHI.match');
    }
  });
});

describe('a gate on a layer hold in the document', () => {
  const gated = (hold: Layout['layers'][number]['bindings'][string]): Layout => ({
    format: 'layerbench/layout@1',
    name: 'Gated',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      {
        id: 'base',
        bindings: {
          LBR: { kind: 'hold_tap', tap: { kind: 'kp', symbol: 's' }, hold },
        },
      },
    ],
  });
  const holdOf = (doc: ReturnType<typeof toCanonicalJson>) =>
    (doc.layers as { bindings: Record<string, Record<string, unknown>> }[])[0].bindings.LBR.hold;

  it('writes a hold that needs another layer held too, and reads it back through parse and serialize', () => {
    const gate: Binding = { kind: 'mo', layer: 'num', requiresLayer: 'sym' };
    const doc = toCanonicalJson(gated(gate));
    expect(holdOf(doc)).toEqual(gate);
    const parsed = safeParseLayout(JSON.parse(JSON.stringify(doc)));
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (!parsed.ok) return;
    const b = parsed.layout.layers[0].bindings.LBR;
    expect(b.kind === 'hold_tap' && b.hold).toEqual(gate);
    expect(toCanonicalJson(parsed.layout)).toEqual(doc);
  });

  it('writes a plain hold and a `to` with no gate', () => {
    expect(holdOf(toCanonicalJson(gated({ kind: 'mo', layer: 'num' })))).toEqual({
      kind: 'mo',
      layer: 'num',
    });
    expect(holdOf(toCanonicalJson(gated({ kind: 'to', layer: 'sym' })))).toEqual({
      kind: 'to',
      layer: 'sym',
    });
  });
});

describe('features in a document', () => {
  const shiftShift = {
    kind: 'mod_morph',
    mods: ['LSHIFT', 'RSHIFT'],
    default: { kind: 'sk', mod: 'LSHIFT' },
    morphed: { kind: 'caps_word', mods: ['LSHIFT'], continueList: ['_', 'Backspace'] },
  };
  const written = {
    ...toCanonicalJson(withBranches([])),
    keys: { space: 'L0', shift: { key: 'R1', kind: 'sk' } },
    layers: [{ id: 'base', bindings: { R1: { kind: 'sk', mod: 'LSHIFT' } } }],
    features: { sentenceCase: { enabled: true }, capsWord: { continueList: ['_', 'Backspace'] } },
  };

  it('is read as the sentence space and the mod morph they made, whichever way it is read', () => {
    for (const layout of [parseLayout(written), safeParseLayout(written)]) {
      const read = 'ok' in layout ? (layout.ok ? layout.layout : undefined) : layout;
      expect(read?.layers[0].bindings.R1).toEqual(shiftShift);
      expect(read?.layers[0].bindings.L0).toEqual({ kind: 'sentence_space' });
      expect(read && 'features' in read).toBe(false);
    }
  });

  it('is written back as those bindings, with no features declared, and reads back as it is', () => {
    const once = toCanonicalJson(parseLayout(written));
    expect('features' in once).toBe(false);
    const bindings = (once.layers as { bindings: Record<string, unknown> }[])[0].bindings;
    expect(bindings.R1).toMatchObject({ kind: 'mod_morph', mods: ['LSHIFT', 'RSHIFT'] });
    expect(bindings.L0).toEqual({ kind: 'sentence_space' });
    expect(toCanonicalJson(parseLayout(once))).toEqual(once);
  });

  it('keeps Magic Breeze, a stored layout that declared them, typing as Magic Romak does', () => {
    const breeze = parseLayout(breezeJson);
    expect('features' in breeze).toBe(false);
    expect(breeze.layers[0].bindings.R1).toEqual(
      bundledLayout('magic-romak')?.layers[0].bindings.R1,
    );
  });

  it('leaves a layout without caps word, and a read layout with it off, as they are', () => {
    const plain = { ...written, features: { sentenceCase: { enabled: true } } };
    expect(parseLayout(plain).layers[0].bindings.R1).toEqual({ kind: 'sk', mod: 'LSHIFT' });
    const off = { ...written, features: { capsWord: { enabled: false } } };
    const read = parseLayout(off);
    expect(read.layers[0].bindings.R1).toEqual({ kind: 'sk', mod: 'LSHIFT' });
    expect('features' in read).toBe(false);
  });
});

describe('sentence case in the document', () => {
  const doc = (features: unknown, L0: unknown = { kind: 'kp', symbol: ' ' }) => ({
    ...toCanonicalJson(withBranches([])),
    layers: [{ id: 'base', bindings: { L0 } }],
    features,
  });

  it("reads a document that set its punctuation or modifier, and leaves them out: they are the module's", () => {
    const parsed = safeParseLayout(doc({ sentenceCase: { after: ['.', ';'], mod: 'LCTRL' } }));
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (parsed.ok) {
      expect(parsed.layout.layers[0].bindings.L0).toEqual({ kind: 'sentence_space' });
      expect('features' in parsed.layout).toBe(false);
      expect('features' in toCanonicalJson(parsed.layout)).toBe(false);
    }
  });

  it('reads and writes a sentence space and a sentence morph as they are', () => {
    const morph = {
      kind: 'sentence_morph',
      default: { kind: 'sl', layer: 'base' },
      pending: { kind: 'kp', symbol: 'x' },
    };
    const written = doc(undefined, {
      kind: 'hold_tap',
      tap: { kind: 'sentence_space' },
      hold: morph,
    });
    const parsed = safeParseLayout(written);
    expect(parsed.ok, parsed.ok ? '' : parsed.error).toBe(true);
    if (parsed.ok) expect(toCanonicalJson(parsed.layout).layers).toEqual(written.layers);
  });
});

describe('a conditional layer in the document', () => {
  const waitingFor = (n: number) => {
    const ids = Array.from({ length: n }, (_, i) => `l${i}`);
    const l = withBranches([]);
    return toCanonicalJson({
      ...l,
      layers: [
        ...l.layers,
        ...[...ids, 't'].map((id) => ({ id, bindings: { '*': { kind: 'trans' as const } } })),
      ],
      conditionalLayers: [{ if: ids, then: 't' }],
    });
  };

  it('waits for at most four layers, which the analysis can bring on in any order', () => {
    expect(safeParseLayout(waitingFor(4)).ok).toBe(true);
    expect(safeParseLayout(waitingFor(5)).ok).toBe(false);
  });

  it('waits for no other conditional layer', () => {
    const json = waitingFor(2);
    json.conditionalLayers = [...(json.conditionalLayers as unknown[]), { if: ['l0'], then: 'l1' }];
    expect(safeParseLayout(json).ok).toBe(false);
  });

  it('brings a layer on by one condition at most', () => {
    const json = waitingFor(2);
    json.conditionalLayers = [...(json.conditionalLayers as unknown[]), { if: ['l0'], then: 't' }];
    expect(safeParseLayout(json).ok).toBe(false);
  });
});

describe("a combo's role in the document", () => {
  const withRoles = (
    roles: (Layout['combos'] extends (infer C)[] | undefined ? C : never)['role'][],
  ) => {
    const l = withBranches([]);
    return {
      ...l,
      combos: roles.map((role, i) => ({
        id: `c${i}`,
        keys: i === 0 ? ['LHM', 'LHI'] : ['LHR', 'LHM'],
        binding: { kind: 'kp' as const, symbol: i === 0 ? 'q' : 'z' },
        ...(role ? { role } : {}),
      })),
    };
  };

  it('writes a command, and leaves a typing combo with no role: the plain case', () => {
    const doc = toCanonicalJson(withRoles([undefined, 'command'])) as {
      combos: { id: string; role?: string }[];
    };
    expect(doc.combos.map((c) => [c.id, c.role])).toEqual([
      ['c0', undefined],
      ['c1', 'command'],
    ]);
    expect(toCanonicalJson(withRoles(['typing']))).toEqual(toCanonicalJson(withRoles([undefined])));
  });

  it('is read back, a command kept and a combo with none a typing one', () => {
    const read = parseLayout(toCanonicalJson(withRoles([undefined, 'command'])));
    expect(read.combos?.map((c) => c.role)).toEqual([undefined, 'command']);
    const compiled = compileLayout(read);
    expect(compiled.combos.map((c) => c.role)).toEqual(['typing', 'command']);
  });

  it('keeps a combo marked as a command, which the analysis never presses', () => {
    const old = { ...withRoles([undefined]), combos: [{ ...withRoles(['command']).combos[0] }] };
    expect(parseLayout(old).combos).toHaveLength(1);
  });
});

describe("a layout's link", () => {
  const linked = (link: string): Layout => ({ ...withBranches([]), author: 'Ana', link });

  it('is kept in the document, after the description', () => {
    const doc = toCanonicalJson({ ...linked('https://example.com/mine'), description: 'Mine.' });
    expect(Object.keys(doc).slice(0, 6)).toEqual([
      'format',
      'name',
      'author',
      'description',
      'link',
      'hostLocale',
    ]);
    const back = safeParseLayout(doc);
    expect(back.ok && back.layout.link).toBe('https://example.com/mine');
  });

  it('is optional, and left out when there is none', () => {
    expect('link' in toCanonicalJson(withBranches([]))).toBe(false);
    expect(safeParseLayout(toCanonicalJson(withBranches([]))).ok).toBe(true);
  });

  it('is one http or https URL', () => {
    for (const link of ['https://example.com', 'http://example.com/a?b#c', 'HTTPS://Example.com']) {
      expect(isLayoutLink(link), link).toBe(true);
    }
    for (const link of [
      'example.com',
      'ftp://example.com',
      'https://',
      'https://a b',
      ' https://a',
      // These two look like URLs but are none: `new URL` will not read them.
      'https://[x',
      'https://a:99999',
    ]) {
      expect(isLayoutLink(link), link).toBe(false);
    }
    expect(safeParseLayout(linked('javascript:alert(1)')).ok).toBe(false);
  });
});

describe('Portuguese declarations in saved layouts', () => {
  it.each([
    [['pt-BR'], ['pt']],
    [['pt', 'pt-BR', 'pt-PT', 'pt'], ['pt']],
    [
      ['en', 'pt-BR', 'es', 'pt', 'pt-PT'],
      ['en', 'pt', 'es'],
    ],
    [
      ['en-US', 'en-GB', 'custom'],
      ['en-US', 'en-GB', 'custom'],
    ],
  ])('cleans %j to %j when read and saved', (languages, expected) => {
    const layout = { ...withBranches([]), languages };
    const doc = { ...toCanonicalJson(withBranches([])), languages };
    expect(parseLayout(doc).languages).toEqual(expected);
    const read = safeParseLayout(doc);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.layout.languages).toEqual(expected);
    expect(toCanonicalJson(layout).languages).toEqual(expected);
    expect(toCanonicalJson(read.layout).languages).toEqual(expected);
    expect(doc.languages).toEqual(languages);
  });
});

describe('a document with bindings that are wrong', () => {
  const withBindings = (bindings: Record<string, unknown>, rest: Record<string, unknown> = {}) => ({
    ...toCanonicalJson(withBranches([])),
    layers: [{ id: 'base', bindings }],
    ...rest,
  });
  /** What `safeParseLayout` says is wrong with a document it refuses at once. */
  const refused = (doc: unknown) => {
    const started = performance.now();
    const parsed = safeParseLayout(doc);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(parsed.ok).toBe(false);
    return parsed.ok ? '' : parsed.error;
  };
  const faultsTold = (error: string) => error.match(/✖/g)?.length;

  it('is refused at once, telling its 3 shallowest faults, however many have no `kind` it knows', () => {
    const keys = Array.from({ length: 20_000 }, (_, i) => [`k${i}`, { kind: 'bogus' }]);
    // A combo of one key, wrong nearer the top than any binding, and read after them all.
    const combos = [{ keys: ['LHM'], binding: { kind: 'none' } }];
    const error = refused(withBindings(Object.fromEntries(keys), { combos }));
    expect(error).toContain('→ at combos[0].keys');
    expect(error).toContain('→ at layers[0].bindings.k0.kind');
    expect(error).toContain('→ at layers[0].bindings.k1.kind');
    expect(error).not.toContain('k2.kind');
    expect(error).toMatch(/\n… and 19998 more$/);
    expect(faultsTold(error)).toBe(3);
  });

  it('tells one fault for each binding, however many its parts have', () => {
    const dance = { kind: 'tap_dance', bindings: Array(20_000).fill({ kind: 'bogus' }) };
    const error = refused(withBindings({ LHM: dance }));
    expect(error).toContain('→ at layers[0].bindings.LHM.bindings[0].kind');
    expect(faultsTold(error)).toBe(1);
    // Each holding the next and 400 that are no binding: a fault would otherwise be copied again at
    // every binding around it.
    let nested: unknown = { kind: 'kp', symbol: 'a' };
    for (let i = 0; i < 100; i++) {
      nested = {
        kind: 'tap_dance',
        bindings: [nested, ...Array.from({ length: 400 }, () => ({}))],
      };
    }
    expect(faultsTold(refused(withBindings({ LHM: nested })))).toBe(1);
  });

  it('is refused, not thrown, when it nests deeper than JavaScript can follow', () => {
    let deep: unknown = { kind: 'kp', symbol: 'a' };
    for (let i = 0; i < 10_000; i++) deep = { kind: 'lt', layer: 'base', tap: deep };
    expect(refused(withBindings({ LHM: deep }))).toMatch(/^The document nests too deep/);
  });
});

describe('a document that holds very many values', () => {
  /** How many values `v` holds, itself included, as the reader counts a document from JSON. */
  const values = (v: unknown): number =>
    typeof v === 'object' && v !== null
      ? Object.values(v).reduce((n: number, x) => n + values(x), 1)
      : 1;
  const base = { ...toCanonicalJson(withBranches([])), languages: [] };
  /** A document of `n` values, all but those of `base` in the languages it is written for. */
  const holding = (n: number, language: unknown = 'en') => ({
    ...base,
    languages: Array(n - values(base)).fill(language),
  });

  it('is read up to 50,000 values, and refused past them before any is read', () => {
    expect(values(holding(50_000))).toBe(50_000);
    expect(safeParseLayout(holding(50_000)).ok).toBe(true);
    const read = vi.spyOn(LayoutSchema, 'safeParse');
    expect(safeParseLayout(holding(50_001))).toEqual({ ok: false, error: TOO_MANY });
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
    expect(() => parseLayout(holding(50_001))).toThrow(TOO_MANY);
  });

  it('counts no field that holds nothing, as JSON writes none', () => {
    // Writing names out gives each combo a `binding` that holds nothing: 30,000 values, not 60,000.
    const parsed = safeParseLayout({ ...base, combos: Array(30_000).fill({}) });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toContain('→ at combos[0].binding');
  });

  it('is refused at once when it is wrong in a million places', () => {
    const doc = { ...base, languages: Array(1_000_000).fill(1) };
    const started = performance.now();
    expect(safeParseLayout(doc)).toEqual({ ok: false, error: TOO_MANY });
    expect(performance.now() - started).toBeLessThan(200);
  });

  it('is refused quickly when every one of its 50,000 values is wrong, telling the shallowest 3', () => {
    const doc = holding(50_000, 1);
    const started = performance.now();
    const parsed = safeParseLayout(doc);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toMatch(
      /^✖ Invalid input: expected string, received number\n {2}→ at languages\[0\]/,
    );
    expect(parsed.error.match(/✖/g)).toHaveLength(3);
    expect(parsed.error).toMatch(new RegExp(`\\n… and ${doc.languages.length - 3} more$`));
  });
});

describe('a binding in the document', () => {
  it('is one of its kinds in the JSON Schema', () => {
    type Kinds = { oneOf: { properties: { kind: { const: string } } }[] };
    const schema = layoutJsonSchema() as {
      $defs: Record<string, Kinds>;
      properties: {
        layers: { items: { properties: { bindings: { additionalProperties: { $ref: string } } } } };
      };
    };
    const { $ref } = schema.properties.layers.items.properties.bindings.additionalProperties;
    const { oneOf } = schema.$defs[$ref.replace('#/$defs/', '')];
    const kinds = oneOf.map((o) => o.properties.kind.const);
    expect(kinds).toContain('kp');
    expect(kinds).toContain('trans');
    // A key is only what the editor can make.
    expect(kinds).not.toContain('raw');
    expect(new Set(kinds).size).toBe(kinds.length);
  });
});

describe('a document that names bindings of its own', () => {
  const kp = (symbol: string) => ({ kind: 'kp', symbol });
  const hv = {
    kind: 'adaptive',
    default: kp('h'),
    triggers: [{ afterAny: ['a'], binding: kp('v') }],
  };
  const altRepeat = {
    kind: 'adaptive',
    default: { kind: 'key_repeat' },
    triggers: [{ afterAny: ['e'], binding: { kind: 'ref', ref: 'hv' } }],
  };
  const saved = (bindings: Record<string, unknown>, behaviors: Record<string, unknown>) => ({
    format: 'layerbench/layout@1',
    name: 'Saved',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [{ id: 'base', bindings }],
    behaviors,
    combos: [{ id: 'hv', keys: ['RHI', 'RHM'], binding: { kind: 'ref', ref: 'hv' } }],
  });
  const old = saved(
    {
      LHI: { kind: 'ref', ref: 'hv' },
      LHM: {
        kind: 'hold_tap',
        tap: { kind: 'ref', ref: 'rep' },
        hold: { kind: 'mod', mod: 'LCTRL' },
      },
      LHR: { kind: 'adaptive', ref: 'hv', default: kp('x') },
      LHP: { kind: 'macro', ref: 'qu', tag: 'mine' },
    },
    { hv, rep: altRepeat, qu: { kind: 'macro', symbols: 'qu', tag: 'qu' } },
  );

  it('opens with each name written out where it was used, and no names left', () => {
    const layout = parseLayout(old);
    expect(layout.layers[0].bindings).toEqual({
      LHI: hv,
      LHM: {
        kind: 'hold_tap',
        tap: { ...altRepeat, triggers: [{ afterAny: ['e'], binding: hv }] },
        hold: { kind: 'mod', mod: 'LCTRL' },
      },
      // A key that built on a name is what it named, with its own fields over it.
      LHR: { ...hv, default: kp('x') },
      LHP: { kind: 'macro', symbols: 'qu', tag: 'mine' },
    });
    expect(layout.combos?.[0].binding).toEqual(hv);
    expect('behaviors' in layout).toBe(false);
    expect('behaviors' in toCanonicalJson(layout)).toBe(false);
    expect(() => compileLayout(layout)).not.toThrow();
    expect(safeParseLayout(old)).toEqual({ ok: true, layout });
  });

  it("reads a key that builds on a name as the compiler did, the key's own fields outside it", () => {
    const parsed = safeParseLayout(
      saved(
        {
          // Its own steps name what it builds on, and are read as any other use of the name.
          LHI: { kind: 'macro', ref: 'x', steps: [{ kind: 'ref', ref: 'x' }] },
          // What `b` builds on in turn was never read: `b` is an empty macro with this key's tag.
          LHM: { kind: 'macro', ref: 'b', tag: 'k' },
        },
        {
          x: { kind: 'macro', symbols: 'x' },
          b: { kind: 'macro', ref: 'c' },
          c: { kind: 'macro', symbols: 'c' },
          hv,
        },
      ),
    );
    expect(parsed.ok && parsed.layout.layers[0].bindings).toEqual({
      LHI: { kind: 'macro', symbols: 'x', steps: [{ kind: 'macro', symbols: 'x' }] },
      LHM: { kind: 'macro', tag: 'k' },
    });
  });

  it('puts a sentence space declared as a feature on the tap of a named tap-hold, as on any key', () => {
    const spaceHold = { kind: 'hold_tap', tap: kp(' '), hold: { kind: 'mod', mod: 'LCTRL' } };
    const layout = parseLayout({
      ...saved({ L0: { kind: 'ref', ref: 'spaceHold' } }, { spaceHold }),
      features: { sentenceCase: {} },
    });
    expect(layout.layers[0].bindings.L0).toEqual({ ...spaceHold, tap: { kind: 'sentence_space' } });
  });

  it('keeps a document that names nothing whole, however deep its bindings nest', () => {
    let deep: unknown = kp('a');
    for (let i = 0; i < 20; i++) deep = { kind: 'hold_tap', tap: deep, hold: kp('b') };
    const { behaviors: _none, combos: _named, ...nameless } = saved({ LHI: deep }, {});
    const layout = parseLayout(nameless);
    expect(layout.layers[0].bindings.LHI).toEqual(deep);
  });

  it('reads a name used several times round a loop no deeper than the compiler did', () => {
    const again = { kind: 'ref', ref: 'again' };
    const layout = parseLayout(
      saved({ LHI: again }, { again: { kind: 'tap_dance', bindings: [again, again, again] } }),
    );
    const dances = (b: Binding): number => (b.kind === 'tap_dance' ? 1 + dances(b.bindings[0]) : 0);
    expect(dances(layout.layers[0].bindings.LHI)).toBe(8);
  });

  it('writes out only so much, however a loop of names repeats or however heavy a name is', () => {
    const again = { kind: 'ref', ref: 'again' };
    const keys = [
      'LTP',
      'LTR',
      'LTM',
      'LTI',
      'LHP',
      'LHR',
      'LHM',
      'LHI',
      'RTI',
      'RTM',
      'RTR',
      'RTP',
    ];
    const everywhere = {
      ...saved(Object.fromEntries(keys.map((k) => [k, again])), {
        again: { kind: 'tap_dance', bindings: [again, again, again, again, again] },
      }),
      combos: keys.slice(1).map((k) => ({ keys: [keys[0], k], binding: again })),
    };
    // A macro that builds on itself, twice in its steps.
    const self = { kind: 'macro', ref: 'self' };
    const selfBuilt = saved({ LHI: self }, { self: { kind: 'macro', steps: [self, self] } });
    // A loop whose every turn holds a long list, many fields the schema does not read, a long text.
    const heavy = { kind: 'ref', ref: 'heavy' };
    const unread = Object.fromEntries(Array.from({ length: 5_000 }, (_, i) => [`x${i}`, i]));
    const heavyLoop = saved(
      { LHI: heavy },
      {
        heavy: {
          kind: 'adaptive',
          default: { kind: 'macro', symbols: 'é'.repeat(50_000) },
          triggers: [
            { afterAny: Array(30_000).fill('a'), binding: heavy },
            { afterAny: ['b'], binding: heavy, ...unread },
          ],
        },
      },
    );
    const looping = (text: string) =>
      saved(
        { LHI: heavy },
        {
          heavy: {
            kind: 'adaptive',
            default: { kind: 'macro', symbols: text },
            triggers: [{ afterAny: Array(1_000).fill('a'), binding: heavy }],
          },
        },
      );
    // One light enough to be written out a few turns before the budget is spent, and heavy enough
    // that the budget, not the depth, stops it.
    const text = 'è'.repeat(40_000);
    const lighter = looping(text);
    // One whose text the document writes six times as long, each character escaped.
    const escaped = looping('\u0001'.repeat(40_000));
    for (const doc of [everywhere, selfBuilt, heavyLoop, lighter, escaped]) {
      expect(JSON.stringify(toCanonicalJson(parseLayout(doc))).length).toBeLessThan(500_000);
    }
    // Written out four turns, where the depth would have let it go eight.
    expect(JSON.stringify(toCanonicalJson(parseLayout(lighter))).split(text)).toHaveLength(5);
  });

  it('is refused when its names write out more than 50,000 values', () => {
    const long = { kind: 'ref', ref: 'long' };
    const behaviors = { long: { kind: 'caps_word', continueList: Array(15_000).fill('a') } };
    // About 15,000 values as it is saved, and 15,000 more at each key that names it.
    expect(safeParseLayout(saved({ LHI: long, LHM: long, LHR: long }, behaviors)).ok).toBe(true);
    expect(
      safeParseLayout(saved({ LHI: long, LHM: long, LHR: long, LHP: long }, behaviors)),
    ).toEqual({ ok: false, error: TOO_MANY });
  });

  it('tells what is wrong in a name used round a loop once, not once for every copy', () => {
    const again = { kind: 'ref', ref: 'again' };
    const parsed = safeParseLayout(
      saved({ LHI: again }, { again: { kind: 'tap_dance', bindings: [again, again, kp('')] } }),
    );
    expect(parsed.ok).toBe(true);
    const wrong = safeParseLayout(
      saved(
        { LHI: again },
        { again: { kind: 'tap_dance', bindings: [again, again, { kind: 'bogus' }] } },
      ),
    );
    expect(wrong.ok).toBe(false);
    if (wrong.ok) return;
    expect(wrong.error).toMatch(
      /^✖ .+\n {2}→ at layers\[0\]\.bindings\.LHI(\.bindings\[\d\])+\.kind$/,
    );
  });

  it('keeps a key whose name led nowhere as Nothing, and one built on it as its own fields', () => {
    const parsed = safeParseLayout(
      saved(
        {
          LHI: { kind: 'ref', ref: 'gone' },
          LHM: { kind: 'ref', ref: 'loop' },
          LHR: { kind: 'macro', ref: 'hv', symbols: 'x' },
          // A name every object has, and no document: it typed nothing, and is Nothing now.
          LHP: { kind: 'ref', ref: 'constructor' },
        },
        { hv, loop: { kind: 'ref', ref: 'around' }, around: { kind: 'ref', ref: 'loop' } },
      ),
    );
    expect(parsed.ok && parsed.layout.layers[0].bindings).toEqual({
      LHI: { kind: 'none' },
      LHM: { kind: 'none' },
      LHR: { kind: 'macro', symbols: 'x' },
      LHP: { kind: 'none' },
    });
  });
});

describe('a document with `raw` keys', () => {
  const kp = (symbol: string) => ({ kind: 'kp', symbol });
  const raw = (label: string) => ({ kind: 'raw', label });
  const holding = (tap: unknown, hold: unknown) => ({ kind: 'hold_tap', tap, hold });
  // FUN, MEDIA and MACROS held on Numbers and Symbols, as Magic Breeze has them.
  const layer = (id: string, bindings: Record<string, unknown>) => ({ id, bindings });
  const old = {
    format: 'layerbench/layout@1',
    name: 'Magic Breeze',
    geometry: { preset: '3x5+2' },
    keys: { space: 'L0' },
    layers: [
      layer('base', {
        LHM: kp('e'),
        L1: raw('Esc'),
        R1: holding(raw('Esc'), { kind: 'mo', layer: 'num' }),
        R0: { kind: 'lt', layer: 'sym', tap: raw('⏎') },
      }),
      layer('magic', { LHM: kp('a') }),
      layer('nav', { LHM: kp('b') }),
      layer('acc', { LHM: kp('é') }),
      layer('num', {
        LHP: holding(kp('1'), raw('FUN')),
        R1: holding(raw('Tab'), raw('MEDIA')),
        LHI: holding({ kind: 'none' }, raw('FUN')),
        LTI: { kind: 'macro', steps: [kp('a'), raw('F1'), kp('b')] },
      }),
      layer('sym', {
        RHP: holding(kp(')'), raw('MACROS')),
        RHR: { kind: 'sentence_morph', default: kp('.'), pending: raw('Esc') },
      }),
    ],
    combos: [
      { id: 'esc', keys: ['LTM', 'LTI'], binding: raw('Esc') },
      { id: 'tab', keys: ['LBM', 'LBI'], binding: holding(raw('Tab'), raw('MEDIA')) },
      {
        id: 'sym',
        keys: ['RTM', 'RTI'],
        binding: holding(raw('Esc'), { kind: 'mo', layer: 'sym' }),
      },
      { id: 'q', keys: ['RBM', 'RBI'], binding: kp('q') },
      { keys: ['LBM', 'LBR'], binding: kp('z') },
    ],
  };

  it('opens with each `raw` key made transparent, a tap of nothing or dropped', () => {
    const parsed = safeParseLayout(old);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const [base, , , , num, sym] = parsed.layout.layers;
    expect(base.bindings).toEqual({
      LHM: kp('e'),
      // Alone: transparent, as a key left unset.
      L1: { kind: 'trans' },
      // Tapped under a hold: it taps nothing, and the hold stays.
      R1: holding({ kind: 'none' }, { kind: 'mo', layer: 'num' }),
      R0: { kind: 'lt', layer: 'sym', tap: { kind: 'none' } },
    });
    // Held: the hold goes, and the key is its tap, or transparent when that taps nothing.
    expect(num.bindings).toEqual({
      LHP: kp('1'),
      R1: { kind: 'trans' },
      LHI: { kind: 'trans' },
      LTI: { kind: 'macro', steps: [kp('a'), kp('b')] },
    });
    expect(sym.bindings).toEqual({
      RHP: kp(')'),
      RHR: { kind: 'sentence_morph', default: kp('.'), pending: { kind: 'trans' } },
    });
    // A combo left transparent goes, as the editor makes none.
    expect(parsed.layout.combos?.map((c) => [c.id, c.binding])).toEqual([
      ['sym', holding({ kind: 'none' }, { kind: 'mo', layer: 'sym' })],
      ['q', kp('q')],
      // An unnamed one keeps the id its place gave it.
      ['combo4', kp('z')],
    ]);
    expect(() => compileLayout(parsed.layout)).not.toThrow();
  });

  it('saves without them', () => {
    const written = JSON.stringify(toCanonicalJson(parseLayout(old)));
    expect(written).not.toContain('"raw"');
    expect(toCanonicalJson(parseLayout(JSON.parse(written)))).toEqual(JSON.parse(written));
  });

  it('still refuses a kind of key it never had, telling only its kind', () => {
    const parsed = safeParseLayout({
      ...old,
      layers: [layer('base', { LHM: { kind: 'bogus' }, LHI: { symbol: 'a' } })],
      combos: [],
    });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toBe(
      '✖ No key is of kind "bogus"\n  → at layers[0].bindings.LHM.kind\n' +
        '✖ A key needs a kind\n  → at layers[0].bindings.LHI.kind',
    );
  });
});
