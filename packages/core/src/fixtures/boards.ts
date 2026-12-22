import { getGeometryPreset } from '../geometry/presets.js';
import type { Binding, Layout, Mod } from '../layout/types.js';
import { withNewLayoutDefaults } from '../layouts/templates.js';

/**
 * A usual set of home row mods, for the tests that type with them: Gui, Ctrl, Alt and Shift from
 * the left pinky in, mirrored on the right, both hands holding the left modifiers. Test-only, as the
 * rest of this folder: no layout written in code holds them but where its author's keymap does.
 */
export const HOME_ROW_MODS: Readonly<Record<string, Mod>> = {
  LHP: 'LGUI',
  LHR: 'LCTRL',
  LHM: 'LALT',
  LHI: 'LSHIFT',
  RHI: 'LSHIFT',
  RHM: 'LALT',
  RHR: 'LCTRL',
  RHP: 'LGUI',
};

/**
 * Eighteen keys, a letter on each finger key, with the default layers a new layout gets: space on
 * the inner left thumb, which holds Numbers, Symbols held on the inner right one, and Extras, on a
 * board with no bottom row, while both are held. Test-only, as the rest of this folder.
 */
export function eighteenKeys(): Layout {
  const ids = ['LTR', 'LTM', 'LTI', 'RTI', 'RTM', 'RTR', 'LHP', 'LHR', 'LHM', 'LHI'];
  const letters = Object.fromEntries(
    [...ids, 'RHI', 'RHM', 'RHR', 'RHP'].map((id, i) => [
      id,
      { kind: 'kp', symbol: 'lgdhuoisrtneac'[i] } as Binding,
    ]),
  );
  return withNewLayoutDefaults(
    {
      format: 'layerbench/layout@1',
      name: 'Eighteen keys',
      hostLocale: 'symbols',
      geometry: { preset: '1222+2' },
      keys: { space: 'L0' },
      layers: [{ id: 'base', bindings: letters }],
    },
    getGeometryPreset('1222+2'),
  );
}

/**
 * A one-shot layer on a thumb, on Ben Vallack Piano's board (1222+2): `s` and `t` under the left
 * ring and index fingers' home keys, `e` under the right middle finger's, space on the outer left
 * thumb, and the outer right thumb, R1, a one-shot onto Alpha 2, where `v` is under the left ring
 * finger's top key and `x` under the right ring finger's home key. Neither is anywhere else, so each
 * is two presses: the thumb's tap, then its key. `set` is left, right, left on finger keys, and `ev`
 * a right finger, the right thumb (inward of it), then a left finger. Test-only, as the rest of this
 * folder.
 */
export function oneShotThumb(): Layout {
  const kp = (symbol: string): Binding => ({ kind: 'kp', symbol });
  return {
    format: 'layerbench/layout@1',
    name: 'One-shot thumb',
    hostLocale: 'symbols',
    geometry: { preset: '1222+2' },
    keys: { space: 'L1' },
    layers: [
      {
        id: 'base',
        bindings: {
          LHR: kp('s'),
          LHI: kp('t'),
          RHM: kp('e'),
          L1: kp(' '),
          R1: { kind: 'sl', layer: 'alpha2' },
        },
      },
      { id: 'alpha2', bindings: { LTR: kp('v'), RHR: kp('x') } },
    ],
  };
}

/**
 * Adaptive keys with no default, on Nordrassil's board (3x6+3): each does something after some keys
 * and has nothing to type of its own. RTI types (`the` after a space, `o` after `a`), as Magic
 * Sturdy's magic key does; L0 and R0 repeat the key before them (after a vowel, after a consonant),
 * as Nordrassil's arcane keys do. Space is on L1. Test-only, as the rest of this folder.
 */
export function adaptiveWithoutDefault(): Layout {
  return {
    format: 'layerbench/layout@1',
    name: 'Adaptive keys without a default',
    hostLocale: 'symbols',
    geometry: { preset: '3x6+3' },
    keys: { space: 'L1' },
    layers: [
      {
        id: 'base',
        bindings: {
          L1: { kind: 'kp', symbol: ' ' },
          RTI: {
            kind: 'adaptive',
            triggers: [
              { afterAny: [' '], binding: { kind: 'macro', symbols: 'the' } },
              { afterAny: ['a'], binding: { kind: 'kp', symbol: 'o' } },
            ],
          },
          L0: {
            kind: 'adaptive',
            triggers: [{ afterAny: [...'aeiou'], binding: { kind: 'key_repeat' } }],
          },
          R0: {
            kind: 'adaptive',
            triggers: [{ afterAny: [...'nrst'], binding: { kind: 'key_repeat' } }],
          },
        },
      },
    ],
  };
}
