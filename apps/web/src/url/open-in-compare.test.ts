import { describe, expect, it, vi } from 'vitest';
import { openInCompare } from './open-in-compare.js';
import { DEFAULT_PARAMS, type Params } from './params.js';

/**
 * Where Analyze's Compare goes. Each row is what the code inline in `Workbench.tsx` decided before
 * it was taken out of it.
 */

const ORIGIN = 'https://layerbench.example';
const params: Params = { ...DEFAULT_PARAMS, corpus: 'en-general', layer: 1, heat: 'effort' };
/** A reference that stays in the address's query, too long for it. */
const LONG_REF = `custom:${'x'.repeat(8_000)}`;

const handoff = (
  over: Partial<Parameters<typeof openInCompare>[0]> = {},
  localSnapshot: () => string | null = () => 'local-draft:kept',
) =>
  openInCompare(
    {
      params,
      ref: 'custom:mine',
      tooLarge: false,
      layer: 0,
      dirty: false,
      storedId: 'mine',
      base: null,
      origin: ORIGIN,
      ...over,
    },
    localSnapshot,
  );

describe('openInCompare', () => {
  it('opens Compare on the link beside Qwerty, with the choices on show and no layer of its own', () => {
    expect(handoff()).toEqual({
      kind: 'open',
      search: { layout: 'custom:mine', corpus: 'en-general', heat: 'effort', b: 'qwerty' },
    });
  });

  it('names the layer on show as Layout A’s, past the first', () => {
    expect(handoff({ layer: 2 })).toEqual({
      kind: 'open',
      search: {
        layout: 'custom:mine',
        corpus: 'en-general',
        heat: 'effort',
        b: 'qwerty',
        layerA: '2',
      },
    });
  });

  it.each([
    [
      'its link',
      { ref: 'inline:whole', storedId: 'variant:v' },
      { kind: 'open', search: { layout: 'inline:whole' } },
    ],
    [
      'what it is stored as, its link too long',
      { ref: LONG_REF, storedId: 'variant:v' },
      { kind: 'local', search: { layout: 'variant:v' }, tooLarge: false },
    ],
    [
      'what it is stored as, too large to carry',
      { ref: 'inline:whole', storedId: 'variant:v', tooLarge: true },
      { kind: 'local', search: { layout: 'variant:v' }, tooLarge: true },
    ],
    [
      'the draft kept in this tab',
      { ref: LONG_REF, storedId: 'variant:v', dirty: true },
      { kind: 'local', search: { layout: 'local-draft:kept' }, tooLarge: false },
    ],
  ])(
    'opens a variant beside its base, by %s, the layer on show Layout A’s alone',
    (_by, over, to) => {
      expect(handoff({ ...over, base: 'custom:theirs', layer: 2 })).toEqual({
        ...to,
        search: {
          ...to.search,
          corpus: 'en-general',
          heat: 'effort',
          b: 'custom:theirs',
          layerA: '2',
        },
      });
    },
  );

  it('opens a clean custom layout by its id on this device, when its link is too long', () => {
    const localSnapshot = vi.fn(() => 'local-draft:kept');
    expect(handoff({ ref: LONG_REF }, localSnapshot)).toEqual({
      kind: 'local',
      search: { layout: 'custom:mine', corpus: 'en-general', heat: 'effort', b: 'qwerty' },
      tooLarge: false,
    });
    expect(localSnapshot).not.toHaveBeenCalled();
  });

  it('opens a clean variant by its own reference on this device, when its link is too long', () => {
    expect(handoff({ ref: LONG_REF, storedId: 'variant:v' })).toMatchObject({
      kind: 'local',
      search: { layout: 'variant:v' },
    });
  });

  it('keeps the draft in this tab, and opens that, when its link is too long', () => {
    const localSnapshot = vi.fn(() => 'local-draft:kept');
    expect(handoff({ ref: LONG_REF, dirty: true }, localSnapshot)).toMatchObject({
      kind: 'local',
      search: { layout: 'local-draft:kept' },
      tooLarge: false,
    });
    expect(localSnapshot).toHaveBeenCalledTimes(1);
  });

  it('keeps a clean layout stored nowhere in this tab, too', () => {
    const localSnapshot = vi.fn(() => 'local-draft:kept');
    expect(handoff({ ref: LONG_REF, storedId: null }, localSnapshot)).toMatchObject({
      kind: 'local',
      search: { layout: 'local-draft:kept' },
    });
    expect(localSnapshot).toHaveBeenCalledTimes(1);
  });

  it('opens a layout too large to carry on this device, by the custom layout it is saved as', () => {
    const localSnapshot = vi.fn(() => 'local-draft:kept');
    // A custom layout's link carries it whole; the address names it by its id instead.
    expect(handoff({ ref: 'inline:whole', tooLarge: true }, localSnapshot)).toEqual({
      kind: 'local',
      search: { layout: 'custom:mine', corpus: 'en-general', heat: 'effort', b: 'qwerty' },
      tooLarge: true,
    });
    expect(localSnapshot).not.toHaveBeenCalled();
  });

  it('opens nothing with nothing kept on this device, saying whether for size or length', () => {
    expect(handoff({ ref: LONG_REF, dirty: true }, () => null)).toEqual({
      kind: 'refused',
      why: 'too-long',
    });
    expect(handoff({ tooLarge: true, dirty: true }, () => null)).toEqual({
      kind: 'refused',
      why: 'too-large',
    });
  });

  it('opens nothing when even what is kept on this device makes the address too long', () => {
    expect(handoff({ ref: LONG_REF, storedId: 'y'.repeat(8_000) })).toEqual({
      kind: 'refused',
      why: 'local-too-long',
    });
  });
});
