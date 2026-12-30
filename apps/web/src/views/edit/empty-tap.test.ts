import { describe, expect, it } from 'vitest';
import { fillEmptyTap } from './empty-tap.js';

const holdShift = {
  kind: 'hold_tap',
  tap: { kind: 'none' },
  hold: { kind: 'mod', mod: 'LSHIFT' },
} as const;

describe('fillEmptyTap', () => {
  it('fills an empty tap with a macro that carries symbols', () => {
    expect(fillEmptyTap(holdShift, { kind: 'macro', symbols: 'á' })).toEqual({
      ...holdShift,
      tap: { kind: 'macro', symbols: 'á' },
    });
  });

  it('replaces the key when the binding is a layer hold', () => {
    const mo = { kind: 'mo', layer: 'num' } as const;
    expect(fillEmptyTap(holdShift, mo)).toBe(mo);
  });

  it('replaces the key when the binding is a modifier', () => {
    const mod = { kind: 'mod', mod: 'LCTRL' } as const;
    expect(fillEmptyTap(holdShift, mod)).toBe(mod);
  });

  it('replaces the key when the binding is a tap-hold', () => {
    const tapHold = { ...holdShift, tap: { kind: 'kp', symbol: 'f' } } as const;
    expect(fillEmptyTap(holdShift, tapHold)).toBe(tapHold);
  });
});
